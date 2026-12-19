// @vitest-environment node
/**
 * „Druk z Twojego pliku” na prawdziwych handlerach `/api/*` (te same co w route.ts): wąski wyjątek
 * od zasady „multipart tylko od administratora”. Sprawdza ustawienie (404), pochodzenie żądania,
 * typ treści, Content-Length przed czytaniem, plik po zawartości, pole-pułapkę, limity prób,
 * zapis poza public/, dostęp do kolekcji przez ogólne API, pobranie pliku i wycenę.
 */
import { randomUUID } from 'crypto'
import { existsSync, readdirSync } from 'fs'
import path from 'path'
import type { Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import config from '@/payload.config'
import { REST_GET, REST_PATCH, REST_POST } from '@payloadcms/next/routes'
import * as analizaNext from 'next/dist/build/analysis/get-page-static-info'
import { getMiddlewareRouteMatcher } from 'next/dist/shared/lib/router/utils/middleware-route-matcher'
import { wyczyscLimity } from '@/lib/bezpieczenstwo/limitProb'
import { zOchronaPrzesylania } from '@/lib/bezpieczenstwo/przesylanie'
import {
  MAKS_CZESCI,
  MAKS_ROWNOCZESNIE,
  czytajCialo,
  formularzZBufora,
  policzCzesci,
  zajmijMiejsce,
} from '@/lib/drukZPliku/cialo'
import { MAKS_ZAPYTAN_DZIENNIE } from '@/lib/drukZPliku/endpoint'
import { KATALOG_PLIKOW, WZOR_NAZWY_NA_DYSKU } from '@/lib/drukZPliku/plik'
import { MAKS_ZADANIE_BAJTY } from '@/lib/drukZPliku/stale'
import { config as konfiguracjaProxy } from '@/proxy'
import type { UstawieniaSklepu } from '@/payload-types'
import { payloadTestowy } from '../../helpers/zamowienia'
import { stlBinarny, trzyMf } from './pliki'

const ADRES = 'http://localhost:3210'
let payload: Payload
let origin = ADRES
let tokenAdministratora = ''
let tokenKlienta = ''
let kolorId = ''
let ustawieniaPrzed: UstawieniaSklepu | null = null

const post = zOchronaPrzesylania(REST_POST(config), payloadTestowy)
const get = REST_GET(config)
const patch = zOchronaPrzesylania(REST_PATCH(config), payloadTestowy)

const parametry = (sciezka: string) => ({
  params: Promise.resolve({ slug: sciezka.split('/').filter(Boolean) }),
})

async function zalogowany(rola: 'admin' | 'customer'): Promise<string> {
  const email = `druk-${rola}-${randomUUID().slice(0, 8)}@test.local`
  const haslo = `Haslo-${randomUUID()}`
  await payload.create({
    collection: 'users',
    data: { email, password: haslo, roles: [rola] },
    overrideAccess: true,
  })
  return (
    (await payload.login({ collection: 'users', data: { email, password: haslo } })).token ?? ''
  )
}

async function ustawPrzyjmowanie(przyjmuje: boolean): Promise<void> {
  await payload.updateGlobal({
    slug: 'ustawienia-sklepu',
    data: { drukZPliku: { przyjmuje } },
    overrideAccess: true,
    context: { disableRevalidate: true },
  })
}

interface OpcjeFormularza {
  plik?: { tresc: Buffer; nazwa: string } | null
  pola?: Record<string, string>
  drugiPlik?: boolean
}

function formularz({ plik, pola = {}, drugiPlik }: OpcjeFormularza = {}): FormData {
  const dane = new FormData()
  const wszystkie = {
    kolor: kolorId,
    ilosc: '2',
    uwagi: 'Wypełnienie 20%',
    imie: 'Anna',
    email: `anna-${randomUUID().slice(0, 6)}@przyklad-sklepu.pl`,
    zgoda: 'tak',
    strona: '',
    ...pola,
  }
  for (const [nazwa, wartosc] of Object.entries(wszystkie)) dane.append(nazwa, wartosc)
  const p = plik === undefined ? { tresc: stlBinarny(1), nazwa: 'kostka.stl' } : plik
  if (p) dane.append('plik', new Blob([new Uint8Array(p.tresc)]), p.nazwa)
  if (drugiPlik) dane.append('drugi', new Blob([new Uint8Array(stlBinarny(1))]), 'b.stl')
  return dane
}

/** Żądanie jak z przeglądarki: multipart z Content-Length, Origin sklepu i adresem klienta. */
async function zadanie(
  dane: FormData,
  opcje: { ip?: string; naglowki?: Record<string, string>; bezDlugosci?: boolean } = {},
): Promise<Request> {
  const wzor = new Request(`${ADRES}/api/druk-z-pliku`, { method: 'POST', body: dane })
  const cialo = Buffer.from(await wzor.arrayBuffer())
  const naglowki = new Headers({
    'content-type': wzor.headers.get('content-type') ?? '',
    origin,
    'x-forwarded-for':
      opcje.ip ?? `10.77.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
    ...(opcje.naglowki ?? {}),
  })
  if (!opcje.bezDlugosci) naglowki.set('content-length', String(cialo.length))
  return new Request(`${ADRES}/api/druk-z-pliku`, {
    method: 'POST',
    headers: naglowki,
    body: cialo,
  })
}

/** Żądanie, którego ciało zgłasza każdą próbę odczytu (sprawdza „odrzucone przed czytaniem”). */
function zadanieSledzone(naglowki: Record<string, string>) {
  let odczytano = false
  const strumien = new ReadableStream<Uint8Array>(
    {
      pull(kontroler) {
        odczytano = true
        kontroler.enqueue(new TextEncoder().encode('--x\r\n'))
        kontroler.close()
      },
    },
    { highWaterMark: 0 },
  )
  const zadanie = new Request(`${ADRES}/api/druk-z-pliku`, {
    method: 'POST',
    headers: { origin, 'x-forwarded-for': '10.78.0.1', ...naglowki },
    body: strumien,
    duplex: 'half',
  } as RequestInit)
  return { zadanie, odczytano: () => odczytano || zadanie.bodyUsed }
}

const wyslij = async (z: Request) => {
  const odp = await post(z, parametry('druk-z-pliku'))
  return {
    status: odp.status,
    json: (await odp.json()) as Record<string, unknown>,
    naglowki: odp.headers,
  }
}

const liczbaZapytan = async () =>
  (await payload.count({ collection: 'zapytania-o-druk', overrideAccess: true })).totalDocs
const plikiNaDysku = () => (existsSync(KATALOG_PLIKOW) ? readdirSync(KATALOG_PLIKOW).length : 0)

beforeAll(async () => {
  payload = await payloadTestowy()
  origin = payload.config.csrf[0] ?? ADRES
  tokenAdministratora = await zalogowany('admin')
  tokenKlienta = await zalogowany('customer')
  ustawieniaPrzed = await payload.findGlobal({ slug: 'ustawienia-sklepu', overrideAccess: true })
  const kolory = await payload.find({
    collection: 'variantOptions',
    where: { hex: { exists: true } },
    limit: 1,
    overrideAccess: true,
  })
  kolorId = String(kolory.docs[0]?.id ?? '')
  // Adres sprzedawcy spoza domen przykładowych, żeby powiadomienie sprzedawcy szło do poczty.
  await payload.updateGlobal({
    slug: 'ustawienia-sklepu',
    data: { email: 'sprzedawca@sklep-testowy.pl', drukZPliku: { przyjmuje: true } },
    overrideAccess: true,
    context: { disableRevalidate: true },
  })
})

beforeEach(() => {
  wyczyscLimity()
  vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
})

afterEach(() => vi.restoreAllMocks())

afterAll(async () => {
  await payload.delete({
    collection: 'zapytania-o-druk',
    where: { id: { exists: true } },
    overrideAccess: true,
  })
  await payload.updateGlobal({
    slug: 'ustawienia-sklepu',
    data: { email: ustawieniaPrzed?.email ?? null, drukZPliku: { przyjmuje: false } },
    overrideAccess: true,
    context: { disableRevalidate: true },
  })
})

describe('POST /api/druk-z-pliku — przyjęcie zapytania', () => {
  it('poprawny STL: 201, zapytanie „nowe”, plik pod losową nazwą poza public/, dwa e-maile', async () => {
    const przed = await liczbaZapytan()
    const dane = formularz({ plik: { tresc: stlBinarny(1), nazwa: '..\\..\\Mój model<1>.stl' } })
    const odp = await wyslij(await zadanie(dane))
    expect(odp.status).toBe(201)
    expect(odp.json.rodzaj).toBe('przyjete')
    expect(odp.naglowki.get('cache-control')).toBe('no-store')
    expect(await liczbaZapytan()).toBe(przed + 1)

    const { docs } = await payload.find({
      collection: 'zapytania-o-druk',
      sort: '-createdAt',
      limit: 1,
      overrideAccess: true,
    })
    const zapytanie = docs[0]!
    expect(zapytanie.stan).toBe('nowe')
    expect(zapytanie.ilosc).toBe(2)
    expect(zapytanie.zgodaO).toBeTruthy()
    expect(zapytanie.stanZmienionyO).toBeTruthy()
    expect(zapytanie.plik?.nazwa).toBe('Mój model1.stl')
    expect(zapytanie.plik?.rodzaj).toBe('stl')
    expect(zapytanie.plik?.naDysku).toMatch(WZOR_NAZWY_NA_DYSKU)
    const sciezka = path.join(KATALOG_PLIKOW, zapytanie.plik!.naDysku!)
    expect(existsSync(sciezka)).toBe(true)
    expect(sciezka.startsWith(path.resolve(process.cwd(), 'public'))).toBe(false)

    const wyslane = vi.mocked(payload.sendEmail).mock.calls.map(([w]) => w as { to: string })
    expect(wyslane.map((w) => w.to)).toEqual(['sprzedawca@sklep-testowy.pl', zapytanie.email])
  })

  it('poprawny 3MF i kolor „dowolny”: 201', async () => {
    const dane = formularz({
      plik: { tresc: trzyMf(), nazwa: 'model.3mf' },
      pola: { kolor: 'dowolny' },
    })
    expect((await wyslij(await zadanie(dane))).status).toBe(201)
  })

  it('pole-pułapka wypełnione: odpowiedź jak po sukcesie, ale bez zapisu, pliku i e-maili', async () => {
    const przed = await liczbaZapytan()
    const pliki = plikiNaDysku()
    const odp = await wyslij(await zadanie(formularz({ pola: { strona: 'https://spam.example' } })))
    expect(odp.status).toBe(201)
    expect(await liczbaZapytan()).toBe(przed)
    expect(plikiNaDysku()).toBe(pliki)
    expect(payload.sendEmail).not.toHaveBeenCalled()
  })
})

describe('POST /api/druk-z-pliku — odrzucenia', () => {
  it('wyłączone w ustawieniach: 404 bez czytania ciała', async () => {
    await ustawPrzyjmowanie(false)
    try {
      const { zadanie: z, odczytano } = zadanieSledzone({
        'content-type': 'multipart/form-data; boundary=x',
        'content-length': '5',
      })
      expect((await post(z, parametry('druk-z-pliku'))).status).toBe(404)
      expect(odczytano()).toBe(false)
    } finally {
      await ustawPrzyjmowanie(true)
    }
  })

  it('program .exe przemianowany na .stl: 415, bez zapisu i bez pliku na dysku', async () => {
    const przed = await liczbaZapytan()
    const pliki = plikiNaDysku()
    const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(4096, 0x90)])
    const odp = await wyslij(await zadanie(formularz({ plik: { tresc: exe, nazwa: 'model.stl' } })))
    expect(odp.status).toBe(415)
    expect((odp.json.bledy as Record<string, string>).plik).toBeTruthy()
    expect(await liczbaZapytan()).toBe(przed)
    expect(plikiNaDysku()).toBe(pliki)
  })

  it('rozszerzenie spoza listy: 415', async () => {
    const odp = await wyslij(
      await zadanie(formularz({ plik: { tresc: stlBinarny(1), nazwa: 'model.obj' } })),
    )
    expect(odp.status).toBe(415)
  })

  it('Content-Length ponad limit: 413 bez czytania ciała', async () => {
    const { zadanie: z, odczytano } = zadanieSledzone({
      'content-type': 'multipart/form-data; boundary=x',
      'content-length': String(MAKS_ZADANIE_BAJTY + 1),
    })
    expect((await post(z, parametry('druk-z-pliku'))).status).toBe(413)
    expect(odczytano()).toBe(false)
  })

  it('bez Content-Length: 411 bez czytania ciała', async () => {
    const { zadanie: z, odczytano } = zadanieSledzone({
      'content-type': 'multipart/form-data; boundary=x',
    })
    expect((await post(z, parametry('druk-z-pliku'))).status).toBe(411)
    expect(odczytano()).toBe(false)
  })

  it('nie multipart: 415; obca strona: 403; bez Origin i Sec-Fetch-Site: 403', async () => {
    const json = zadanieSledzone({ 'content-type': 'application/json', 'content-length': '2' })
    expect((await post(json.zadanie, parametry('druk-z-pliku'))).status).toBe(415)
    const obca = await zadanie(formularz(), { naglowki: { origin: 'https://obca-strona.example' } })
    expect((await wyslij(obca)).status).toBe(403)
    const bezOrigin = await zadanie(formularz())
    const naglowki = new Headers(bezOrigin.headers)
    naglowki.delete('origin')
    const z = new Request(bezOrigin.url, {
      method: 'POST',
      headers: naglowki,
      body: await bezOrigin.arrayBuffer(),
    })
    expect((await wyslij(z)).status).toBe(403)
  })

  it('błędy pól: 400 z błędami przy polach, bez zapisu', async () => {
    const przed = await liczbaZapytan()
    const odp = await wyslij(
      await zadanie(formularz({ pola: { ilosc: '51', email: 'zly', zgoda: '' }, plik: null })),
    )
    expect(odp.status).toBe(400)
    expect(Object.keys(odp.json.bledy as object).sort()).toEqual([
      'email',
      'ilosc',
      'plik',
      'zgoda',
    ])
    expect(await liczbaZapytan()).toBe(przed)
  })

  it('dwa pliki w jednym formularzu: 400', async () => {
    expect((await wyslij(await zadanie(formularz({ drugiPlik: true })))).status).toBe(400)
  })

  it('limit przyjętych zapytań z adresu (3 na godzinę): czwarte 429 z Retry-After', async () => {
    const ip = '10.79.0.1'
    for (let i = 0; i < 3; i++)
      expect((await wyslij(await zadanie(formularz(), { ip }))).status).toBe(201)
    const odp = await wyslij(await zadanie(formularz(), { ip }))
    expect(odp.status).toBe(429)
    expect(Number(odp.naglowki.get('retry-after'))).toBeGreaterThan(0)
    // Inny adres nadal może wysłać.
    expect((await wyslij(await zadanie(formularz(), { ip: '10.79.0.2' }))).status).toBe(201)
  })

  it('limit prób z adresu (także nieudanych): po 10 próbach 429', async () => {
    const ip = '10.79.1.1'
    const zly = () => formularz({ plik: { tresc: Buffer.from('MZ....'), nazwa: 'a.stl' } })
    for (let i = 0; i < 10; i++)
      expect((await wyslij(await zadanie(zly(), { ip }))).status).toBe(415)
    expect((await wyslij(await zadanie(formularz(), { ip }))).status).toBe(429)
  })

  it('łączny limit dzienny z bazy: 429', async () => {
    const count = payload.count.bind(payload)
    vi.spyOn(payload, 'count').mockImplementation(((argumenty: Parameters<Payload['count']>[0]) =>
      argumenty.collection === 'zapytania-o-druk'
        ? Promise.resolve({ totalDocs: MAKS_ZAPYTAN_DZIENNIE })
        : count(argumenty)) as Payload['count'])
    const odp = await wyslij(await zadanie(formularz()))
    expect(odp.status).toBe(429)
  })
})

describe('czytanie ciała i równoległe żądania', () => {
  const strumien = (porcje: number, rozmiar: number, zawies = false) =>
    new Request(`${ADRES}/x`, {
      method: 'POST',
      body: new ReadableStream<Uint8Array>({
        async pull(kontroler) {
          if (porcje-- > 0) kontroler.enqueue(new Uint8Array(rozmiar))
          else if (zawies) await new Promise(() => undefined)
          else kontroler.close()
        },
      }),
      duplex: 'half',
    } as RequestInit)

  it('przerywa po przekroczeniu limitu bajtów (413) i po czasie (408)', async () => {
    expect(await czytajCialo(strumien(5, 1000), 3000)).toMatchObject({ ok: false, status: 413 })
    expect(await czytajCialo(strumien(1, 10, true), 1000, 50)).toMatchObject({
      ok: false,
      status: 408,
    })
    const ok = await czytajCialo(strumien(3, 100), 3000)
    expect(ok.ok && ok.bufor.length).toBe(300)
  })

  it(`najwyżej ${MAKS_ROWNOCZESNIE} pliki czytane naraz`, () => {
    const zajete = Array.from({ length: MAKS_ROWNOCZESNIE }, () => zajmijMiejsce())
    expect(zajete.every(Boolean)).toBe(true)
    expect(zajmijMiejsce()).toBeNull()
    zajete.forEach((zwolnij) => zwolnij?.())
    const kolejne = zajmijMiejsce()
    expect(kolejne).not.toBeNull()
    kolejne?.()
  })

  it('jeden adres zajmuje najwyżej jedno miejsce (wolne połączenia nie blokują innych)', () => {
    const pierwsze = zajmijMiejsce('10.80.0.1')
    expect(pierwsze).not.toBeNull()
    expect(zajmijMiejsce('10.80.0.1')).toBeNull()
    const inny = zajmijMiejsce('10.80.0.2')
    expect(inny).not.toBeNull()
    pierwsze?.()
    inny?.()
    const znowu = zajmijMiejsce('10.80.0.1')
    expect(znowu).not.toBeNull()
    znowu?.()
  })

  it('zbyt wiele części multipart odrzucone przed parserem: 400', async () => {
    const granica = 'granica123'
    const czesci = Array.from(
      { length: MAKS_CZESCI + 5 },
      (_, i) => `--${granica}\r\nContent-Disposition: form-data; name="p${i}"\r\n\r\nx\r\n`,
    ).join('')
    const bufor = Buffer.from(`${czesci}--${granica}--\r\n`)
    const typ = `multipart/form-data; boundary=${granica}`
    expect(policzCzesci(bufor, typ)).toBeGreaterThan(MAKS_CZESCI)
    expect(await formularzZBufora(bufor, typ)).toBeNull()
    const odp = await wyslij(
      new Request(`${ADRES}/api/druk-z-pliku`, {
        method: 'POST',
        headers: {
          'content-type': typ,
          'content-length': String(bufor.length),
          origin,
          'x-forwarded-for': '10.80.1.1',
        },
        body: bufor,
      }),
    )
    expect(odp.status).toBe(400)
  })
})

describe('kolekcja zapytań przez ogólne API i pobranie pliku', () => {
  const rest = async (
    metoda: 'GET' | 'POST' | 'PATCH',
    sciezka: string,
    token?: string,
    body?: unknown,
  ) => {
    const naglowki = new Headers({ origin })
    if (token) naglowki.set('authorization', `JWT ${token}`)
    if (body !== undefined) naglowki.set('content-type', 'application/json')
    const z = new Request(`${ADRES}/api/${sciezka}`, {
      method: metoda,
      headers: naglowki,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const obsluga = metoda === 'GET' ? get : metoda === 'POST' ? post : patch
    return obsluga(z, parametry(sciezka.split('?')[0]!))
  }

  async function noweZapytanie() {
    expect((await wyslij(await zadanie(formularz()))).status).toBe(201)
    const { docs } = await payload.find({
      collection: 'zapytania-o-druk',
      sort: '-createdAt',
      limit: 1,
      overrideAccess: true,
    })
    return docs[0]!
  }

  it('gość i klient nie czytają ani nie tworzą zapytań; administrator czyta, ale nie tworzy', async () => {
    const zapytanie = await noweZapytanie()
    for (const token of [undefined, tokenKlienta]) {
      expect((await rest('GET', 'zapytania-o-druk', token)).status).toBe(403)
      expect((await rest('GET', `zapytania-o-druk/${zapytanie.id}`, token)).status).toBe(403)
      expect((await rest('POST', 'zapytania-o-druk', token, { imie: 'x' })).status).toBe(403)
    }
    expect((await rest('GET', 'zapytania-o-druk', tokenAdministratora)).status).toBe(200)
    const tworzenie = await rest('POST', 'zapytania-o-druk', tokenAdministratora, {
      imie: 'x',
      email: 'x@x.pl',
      kolor: 'x',
      ilosc: 1,
    })
    expect(tworzenie.status).toBe(403)
  })

  it('administrator nie zmieni nazwy pliku na dysku przez API', async () => {
    const zapytanie = await noweZapytanie()
    const odp = await rest('PATCH', `zapytania-o-druk/${zapytanie.id}`, tokenAdministratora, {
      plik: { naDysku: '../sklep.db' },
      odpowiedz: 'Sprawdzam model.',
    })
    expect(odp.status).toBe(200)
    const po = await payload.findByID({
      collection: 'zapytania-o-druk',
      id: zapytanie.id,
      overrideAccess: true,
    })
    expect(po.plik?.naDysku).toBe(zapytanie.plik?.naDysku)
    expect(po.odpowiedz).toBe('Sprawdzam model.')
  })

  it('pobranie pliku: administrator dostaje załącznik octet-stream z nosniff; gość 401, klient 403', async () => {
    const zapytanie = await noweZapytanie()
    const sciezka = `panel/zapytania-o-druk/${zapytanie.id}/plik`
    const odp = await rest('GET', sciezka, tokenAdministratora)
    expect(odp.status).toBe(200)
    expect(odp.headers.get('content-type')).toBe('application/octet-stream')
    expect(odp.headers.get('content-disposition')).toMatch(
      /^attachment; filename="zapytanie-\d+\.stl"/,
    )
    expect(odp.headers.get('x-content-type-options')).toBe('nosniff')
    expect(odp.headers.get('cache-control')).toBe('no-store')
    expect(Buffer.from(await odp.arrayBuffer()).equals(stlBinarny(1))).toBe(true)

    expect((await rest('GET', sciezka)).status).toBe(401)
    expect((await rest('GET', sciezka, tokenKlienta)).status).toBe(403)
    expect(
      (await rest('GET', 'panel/zapytania-o-druk/999999/plik', tokenAdministratora)).status,
    ).toBe(404)
    expect(
      (await rest('GET', 'panel/zapytania-o-druk/..%2F..%2Fsklep.db/plik', tokenAdministratora))
        .status,
    ).toBe(404)
  })

  it('wycena: bez ceny 400, z ceną e-mail do klienta i stan „wycenione”; gość 401', async () => {
    const zapytanie = await noweZapytanie()
    const sciezka = `panel/zapytania-o-druk/${zapytanie.id}/wycena`
    expect((await rest('POST', sciezka, undefined, {})).status).toBe(401)
    expect((await rest('POST', sciezka, tokenAdministratora, {})).status).toBe(400)

    await payload.update({
      collection: 'zapytania-o-druk',
      id: zapytanie.id,
      data: { cenaGrosze: 8900, odpowiedz: 'Wydruk w 3 dni robocze.' },
      overrideAccess: true,
    })
    vi.mocked(payload.sendEmail).mockClear()
    expect((await rest('POST', sciezka, tokenAdministratora, {})).status).toBe(200)
    const [wiadomosc] = vi.mocked(payload.sendEmail).mock.calls[0] as [{ to: string; text: string }]
    expect(wiadomosc.to).toBe(zapytanie.email)
    expect(wiadomosc.text).toContain('89,00')
    expect(wiadomosc.text).toContain('Wydruk w 3 dni robocze.')
    const po = await payload.findByID({
      collection: 'zapytania-o-druk',
      id: zapytanie.id,
      overrideAccess: true,
    })
    expect(po.stan).toBe('wycenione')
    expect(po.wycenaWyslanaO).toBeTruthy()
  })
})

describe('ochrona przesyłania poza formularzem bez zmian', () => {
  it('/api/media multipart bez logowania nadal 401', async () => {
    const dane = new FormData()
    dane.append('_payload', JSON.stringify({ alt: 'x' }))
    dane.append('file', new Blob([new Uint8Array(stlBinarny(1))]), 'a.png')
    const odp = await post(
      new Request(`${ADRES}/api/media`, { method: 'POST', body: dane }),
      parametry('media'),
    )
    expect(odp.status).toBe(401)
  })

  it('proxy omija multipart tylko dokładnie na /api/druk-z-pliku', () => {
    const { getMiddlewareMatchers } = analizaNext as unknown as {
      getMiddlewareMatchers: (
        m: unknown,
        k: unknown,
      ) => Parameters<typeof getMiddlewareRouteMatcher>[0]
    }
    const dopasuj = getMiddlewareRouteMatcher(getMiddlewareMatchers(konfiguracjaProxy.matcher, {}))
    const pasuje = (sciezka: string, typ = 'multipart/form-data; boundary=x') =>
      dopasuj(sciezka, { headers: { 'content-type': typ } } as never, {})
    expect(pasuje('/api/druk-z-pliku')).toBe(false)
    expect(pasuje('/api/druk-z-pliku/inne')).toBe(true)
    expect(pasuje('/api/druk-z-pliku-podrobione')).toBe(true)
    expect(pasuje('/api/zapytania-o-druk')).toBe(true)
    expect(pasuje('/api/panel/zapytania-o-druk/1/wycena')).toBe(true)
    // Bez multipart ta sama ścieżka idzie przez zwykły limit ciała w proxy.
    expect(pasuje('/api/druk-z-pliku', 'application/json')).toBe(true)
  })
})
