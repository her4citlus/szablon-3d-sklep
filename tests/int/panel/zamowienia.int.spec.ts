// @vitest-environment node
/**
 * Endpointy panelu: uprawnienia (gość 401, klient 403, administrator 200), przejścia stanów
 * przyciskami, historia zmian, e-maile do klienta, eksport CSV.
 */
import { randomUUID } from 'crypto'
import type { Payload } from 'payload'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { REST_GET } from '@payloadcms/next/routes'

import { ktoIZrodlo } from '@/collections/Zamowienia/historia'
import config from '@/payload.config'
import { anulujNieoplaconePrzelewy, dniNaWplate } from '@/lib/porzadki'
import { MAKS_WIERSZY_EKSPORTU } from '@/panel/endpointy'
import { BOM } from '@/panel/eksport/csv'
import { pobierzDanePulpitu } from '@/panel/pulpit/dane'
import { pobierzWplatyDoWyjasnienia } from '@/panel/pulpit/wplatyDoWyjasnienia'
import type { Order } from '@/payload-types'
import { rest, zalogujRest } from '../../helpers/rest'
import { nowyKlient, payloadTestowy, zamowienieGoscia } from '../../helpers/zamowienia'

let payload: Payload
let tokenAdmina: string
let tokenKlienta: string
let emailAdmina: string

const losoweIp = (): string =>
  `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.9`

async function kontoZTokenem(
  rola: 'admin' | 'customer',
): Promise<{ email: string; token: string }> {
  const email = `${rola}-${randomUUID().slice(0, 8)}@test.local`
  const haslo = `Haslo-${randomUUID()}`
  await payload.create({
    collection: 'users',
    data: { email, password: haslo, roles: [rola] },
    overrideAccess: true,
  })
  return { email, token: await zalogujRest(email, haslo, losoweIp()) }
}

const przejscie = (id: number | string, body: Record<string, unknown>, token?: string) =>
  rest('POST', `/panel/zamowienia/${id}/przejscie`, { body, token })

const odczytaj = (id: number): Promise<Order> =>
  payload.findByID({ collection: 'orders', id, depth: 0, overrideAccess: true })

async function pobierzCsv(zapytanie: string, token?: string): Promise<Response> {
  const url = new URL(`/api/panel/zamowienia/eksport${zapytanie}`, 'http://localhost:3210')
  const naglowki = new Headers(token ? { Authorization: `JWT ${token}` } : {})
  return REST_GET(config)(new Request(url, { headers: naglowki }), {
    params: Promise.resolve({ slug: ['panel', 'zamowienia', 'eksport'] }),
  })
}

beforeAll(async () => {
  payload = await payloadTestowy()
  const admin = await kontoZTokenem('admin')
  tokenAdmina = admin.token
  emailAdmina = admin.email
  tokenKlienta = (await kontoZTokenem('customer')).token
})

describe('uprawnienia endpointów panelu', () => {
  it('zmiana stanu: gość 401, klient 403, administrator 200', async () => {
    const z = await zamowienieGoscia(payload)
    expect((await przejscie(z.id, { na: 'oplacone' })).status).toBe(401)
    expect((await przejscie(z.id, { na: 'oplacone' }, tokenKlienta)).status).toBe(403)
    expect((await odczytaj(z.id)).status).toBe('oczekuje-na-platnosc')

    const odp = await przejscie(z.id, { na: 'oplacone' }, tokenAdmina)
    expect(odp.status).toBe(200)
    expect(odp.json.zamowienie).toMatchObject({ id: z.id, status: 'oplacone' })
    expect(odp.naglowki.get('cache-control')).toBe('no-store')
  })

  it('eksport CSV: gość 401, klient 403, administrator 200', async () => {
    expect((await pobierzCsv('')).status).toBe(401)
    expect((await pobierzCsv('', tokenKlienta)).status).toBe(403)
    const odp = await pobierzCsv('', tokenAdmina)
    expect(odp.status).toBe(200)
    expect(odp.headers.get('content-type')).toBe('text/csv; charset=utf-8')
    expect(odp.headers.get('content-disposition')).toMatch(/^attachment; filename="zamowienia_/)
    expect(odp.headers.get('cache-control')).toBe('no-store')
  })

  it('właściciel zamówienia (klient) też nie zmieni stanu przez endpoint panelu', async () => {
    const klient = await nowyKlient(payload, 'wlasciciel-panel')
    const z = await zamowienieGoscia(payload)
    await payload.db.updateOne({ collection: 'orders', id: z.id, data: { customer: klient.id } })
    expect((await przejscie(z.id, { na: 'anulowane' }, tokenKlienta)).status).toBe(403)
    expect((await odczytaj(z.id)).status).toBe('oczekuje-na-platnosc')
  })
})

describe('przejścia stanów przyciskami', () => {
  it('przelew: opłacone → w druku → wysłane z numerem przesyłki; historia i e-maile', async () => {
    const wysylka = vi.spyOn(payload, 'sendEmail')
    const z = await zamowienieGoscia(payload)
    wysylka.mockClear()

    expect((await przejscie(z.id, { na: 'oplacone' }, tokenAdmina)).status).toBe(200)
    const oplacone = await odczytaj(z.id)
    expect(oplacone.status).toBe('oplacone')
    expect(oplacone.platnosc?.sposobPotwierdzenia).toBe('recznie')
    expect(oplacone.platnosc?.potwierdzonoO).toBeTruthy()

    expect((await przejscie(z.id, { na: 'w-druku' }, tokenAdmina)).status).toBe(200)
    const wyslij = await przejscie(
      z.id,
      { na: 'wyslane', przewoznik: 'InPost', numerPrzesylki: '620012345678901234567890' },
      tokenAdmina,
    )
    expect(wyslij.status).toBe(200)

    const koniec = await odczytaj(z.id)
    expect(koniec.status).toBe('wyslane')
    expect(koniec.przesylka).toMatchObject({
      przewoznik: 'InPost',
      numer: '620012345678901234567890',
    })
    expect(koniec.przesylka?.wyslanoO).toBeTruthy()

    // Historia: kto, kiedy, z czego na co — trzy wpisy w kolejności zmian.
    const historia = koniec.historia ?? []
    expect(historia.map((w) => [w.z, w.na])).toEqual([
      ['oczekuje-na-platnosc', 'oplacone'],
      ['oplacone', 'w-druku'],
      ['w-druku', 'wyslane'],
    ])
    for (const wpis of historia) {
      expect(wpis.kto).toBe(emailAdmina)
      expect(wpis.zrodlo).toBe('panel')
      expect(Number.isNaN(new Date(wpis.kiedy ?? '').getTime())).toBe(false)
    }

    // E-mail o wysyłce z numerem przesyłki.
    const wiadomosci = wysylka.mock.calls.map(([w]) => w as { subject?: string; text?: string })
    const oWysylce = wiadomosci.find((w) => w.subject?.includes('zostało wysłane'))
    expect(oWysylce?.text).toContain('620012345678901234567890')
    expect(oWysylce?.text).toContain('InPost')
    wysylka.mockRestore()
  })

  it('nie da się przeskoczyć płatności ani cofnąć wysłanego; powtórka kroku daje 409', async () => {
    const z = await zamowienieGoscia(payload)
    expect((await przejscie(z.id, { na: 'w-druku' }, tokenAdmina)).status).toBe(409)
    expect((await przejscie(z.id, { na: 'wyslane' }, tokenAdmina)).status).toBe(409)
    expect((await przejscie(z.id, { na: 'nieznany' }, tokenAdmina)).status).toBe(400)
    expect((await odczytaj(z.id)).status).toBe('oczekuje-na-platnosc')

    expect((await przejscie(z.id, { na: 'oplacone' }, tokenAdmina)).status).toBe(200)
    expect((await przejscie(z.id, { na: 'oplacone' }, tokenAdmina)).status).toBe(409)
    expect((await przejscie(z.id, { na: 'wyslane' }, tokenAdmina)).status).toBe(200)
    expect((await przejscie(z.id, { na: 'anulowane' }, tokenAdmina)).status).toBe(409)
    expect((await przejscie(z.id, { na: 'oplacone' }, tokenAdmina)).status).toBe(409)
    expect((await odczytaj(z.id)).historia).toHaveLength(2)
  })

  it('dwa równoczesne kliknięcia: dokładnie jedno przejście i jeden wpis w historii', async () => {
    const z = await zamowienieGoscia(payload)
    const wyniki = await Promise.all(
      Array.from({ length: 4 }, () => przejscie(z.id, { na: 'oplacone' }, tokenAdmina)),
    )
    expect(wyniki.map((w) => w.status).sort()).toEqual([200, 409, 409, 409])
    const po = await odczytaj(z.id)
    expect(po.historia).toHaveLength(1)
    const transakcje = await payload.find({
      collection: 'transactions',
      where: { order: { equals: z.id } },
      depth: 0,
      overrideAccess: true,
    })
    expect(transakcje.docs.filter((t) => t.status === 'succeeded').length).toBeLessThanOrEqual(1)
  })

  it('anulowanie: e-mail do klienta, wpis w historii, stan końcowy', async () => {
    const wysylka = vi.spyOn(payload, 'sendEmail')
    const z = await zamowienieGoscia(payload)
    wysylka.mockClear()
    expect((await przejscie(z.id, { na: 'anulowane' }, tokenAdmina)).status).toBe(200)

    const po = await odczytaj(z.id)
    expect(po.status).toBe('anulowane')
    expect(po.historia?.[0]).toMatchObject({
      z: 'oczekuje-na-platnosc',
      na: 'anulowane',
      kto: emailAdmina,
    })
    const tematy = wysylka.mock.calls.map(([w]) => (w as { subject?: string }).subject ?? '')
    expect(tematy.some((t) => t.includes('anulowane'))).toBe(true)
    expect((await przejscie(z.id, { na: 'oplacone' }, tokenAdmina)).status).toBe(409)
    wysylka.mockRestore()
  })

  it('przywrócenie anulowanego przyciskiem: tylko ze znacznikiem, transakcje zamknięte, jeden e-mail', async () => {
    const z = await zamowienieGoscia(payload)
    const DZIEN = 24 * 60 * 60 * 1000
    await anulujNieoplaconePrzelewy(payload, Date.now() + (dniNaWplate() + 1) * DZIEN)
    const anulowane = await odczytaj(z.id)
    expect(anulowane.status).toBe('anulowane')
    expect(anulowane.anulowanoAutomatycznieO).toBeTruthy()

    const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    expect((await przejscie(z.id, { na: 'oplacone' }, tokenAdmina)).status).toBe(200)

    const po = await odczytaj(z.id)
    expect(po.status).toBe('oplacone')
    expect(po.historia?.at(-1)).toMatchObject({ z: 'anulowane', na: 'oplacone', kto: emailAdmina })
    const transakcje = await payload.find({
      collection: 'transactions',
      where: { order: { equals: z.id } },
      depth: 0,
      overrideAccess: true,
    })
    expect(transakcje.docs.every((t) => t.status === 'succeeded')).toBe(true)
    const doKlienta = wysylka.mock.calls.filter(
      ([w]) => (w as { to?: string }).to === z.customerEmail,
    )
    expect(doKlienta).toHaveLength(1)
    wysylka.mockRestore()
  })

  it('przywrócenie czyści znaczniki: drugi raz się nie da, pulpit przestaje je pokazywać', async () => {
    const z = await zamowienieGoscia(payload)
    expect((await przejscie(z.id, { na: 'anulowane' }, tokenAdmina)).status).toBe(200)
    await payload.db.updateOne({
      collection: 'orders',
      id: z.id,
      data: {
        wplataDoWyjasnienia: {
          kwotaGrosze: z.amount,
          waluta: 'PLN',
          otrzymanoO: new Date().toISOString(),
          dostawca: 'testowy',
          idPlatnosci: `test_${randomUUID()}`,
        },
        anulowanoAutomatycznieO: new Date().toISOString(),
      },
    })
    expect((await pobierzWplatyDoWyjasnienia(payload)).map((w) => w.id)).toContain(z.id)

    const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    expect((await przejscie(z.id, { na: 'oplacone' }, tokenAdmina)).status).toBe(200)
    const po = await odczytaj(z.id)
    expect(po.status).toBe('oplacone')
    expect(po.wplataDoWyjasnienia?.otrzymanoO ?? null).toBeNull()
    expect(po.anulowanoAutomatycznieO ?? null).toBeNull()
    expect(po.historia?.at(-1)).toMatchObject({ z: 'anulowane', na: 'oplacone', kto: emailAdmina })
    expect((await pobierzWplatyDoWyjasnienia(payload)).map((w) => w.id)).not.toContain(z.id)

    expect((await przejscie(z.id, { na: 'anulowane' }, tokenAdmina)).status).toBe(200)
    expect((await przejscie(z.id, { na: 'oplacone' }, tokenAdmina)).status).toBe(409)
    expect((await odczytaj(z.id)).status).toBe('anulowane')
    wysylka.mockRestore()
  })

  it('znaczniki znikają w tym samym zapisie co zmiana stanu, nawet gdy drugi zapis zawiedzie', async () => {
    const z = await zamowienieGoscia(payload)
    expect((await przejscie(z.id, { na: 'anulowane' }, tokenAdmina)).status).toBe(200)
    await payload.db.updateOne({
      collection: 'orders',
      id: z.id,
      data: {
        wplataDoWyjasnienia: { kwotaGrosze: z.amount, otrzymanoO: new Date().toISOString() },
        anulowanoAutomatycznieO: new Date().toISOString(),
      },
    })
    const oryginal = payload.update.bind(payload)
    const zapis = vi
      .spyOn(payload, 'update')
      .mockImplementation(((argumenty: { collection: string; id?: unknown }) =>
        argumenty.collection === 'orders' && argumenty.id === z.id
          ? Promise.reject(new Error('awaria zapisu'))
          : oryginal(
              argumenty as Parameters<typeof oryginal>[0],
            )) as unknown as typeof payload.update)
    const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    expect((await przejscie(z.id, { na: 'oplacone' }, tokenAdmina)).status).toBe(200)
    zapis.mockRestore()
    wysylka.mockRestore()

    const po = await odczytaj(z.id)
    expect(po.status).toBe('oplacone')
    expect(po.wplataDoWyjasnienia?.otrzymanoO ?? null).toBeNull()
    expect(po.wplataDoWyjasnienia?.kwotaGrosze ?? null).toBeNull()
    expect(po.anulowanoAutomatycznieO ?? null).toBeNull()
  })

  it('pulpit pokazuje wpłatę do wyjaśnienia tylko przy anulowanym zamówieniu', async () => {
    const z = await zamowienieGoscia(payload)
    await przejscie(z.id, { na: 'oplacone' }, tokenAdmina)
    await payload.db.updateOne({
      collection: 'orders',
      id: z.id,
      data: { wplataDoWyjasnienia: { otrzymanoO: new Date().toISOString() } },
    })
    expect((await pobierzWplatyDoWyjasnienia(payload)).map((w) => w.id)).not.toContain(z.id)
  })

  it('automatyczne anulowanie przelewu: wpis historii „sklep” i e-mail do klienta', async () => {
    const z = await zamowienieGoscia(payload)
    const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    const DZIEN = 24 * 60 * 60 * 1000
    await anulujNieoplaconePrzelewy(payload, Date.now() + (dniNaWplate() + 1) * DZIEN)
    const po = await odczytaj(z.id)
    expect(po.status).toBe('anulowane')
    expect(po.historia?.at(-1)).toMatchObject({
      z: 'oczekuje-na-platnosc',
      na: 'anulowane',
      kto: 'sklep',
      zrodlo: 'system',
    })
    const tematy = wysylka.mock.calls
      .filter(([w]) => (w as { to?: string }).to === z.customerEmail)
      .map(([w]) => (w as { subject?: string }).subject ?? '')
    expect(tematy).toContain(`Zamówienie ${z.numer} zostało anulowane`)
    wysylka.mockRestore()
  })

  it('złe dane przesyłki i nieistniejące zamówienie są odrzucane czytelnym błędem', async () => {
    const z = await zamowienieGoscia(payload)
    await przejscie(z.id, { na: 'oplacone' }, tokenAdmina)
    const zaDlugi = await przejscie(
      z.id,
      { na: 'wyslane', numerPrzesylki: 'x'.repeat(80) },
      tokenAdmina,
    )
    expect(zaDlugi.status).toBe(400)
    expect(zaDlugi.json.blad).toEqual(expect.any(String))
    expect((await odczytaj(z.id)).status).toBe('oplacone')

    const zaKrotki = await przejscie(z.id, { na: 'wyslane', numerPrzesylki: 'abc' }, tokenAdmina)
    expect(zaKrotki.status).toBe(400)
    expect(zaKrotki.json.blad).toContain('6')
    expect((await odczytaj(z.id)).status).toBe('oplacone')

    expect((await przejscie(99999999, { na: 'oplacone' }, tokenAdmina)).status).toBe(404)
    expect((await przejscie('a%20b', { na: 'oplacone' }, tokenAdmina)).status).toBe(404)
  })

  it('historii i stanu nie da się nadpisać zwykłym zapisem REST', async () => {
    const z = await zamowienieGoscia(payload)
    await przejscie(z.id, { na: 'oplacone' }, tokenAdmina)
    await rest('PATCH', `/orders/${z.id}`, {
      token: tokenAdmina,
      body: {
        historia: [],
        amount: 1,
        kwotaPozycji: 1,
        notatkaWewnetrzna: 'Klient dzwonił w sprawie koloru.',
      },
    })
    const po = await odczytaj(z.id)
    expect(po.historia).toHaveLength(1)
    expect(po.amount).toBe(z.amount)
    expect(po.kwotaPozycji).toBe(z.kwotaPozycji)
    expect(po.notatkaWewnetrzna).toBe('Klient dzwonił w sprawie koloru.')
  })

  it('zapis formularza z polem status: notatka zapisana, stan i historia bez zmian', async () => {
    const z = await zamowienieGoscia(payload)
    const odp = await rest('PATCH', `/orders/${z.id}`, {
      token: tokenAdmina,
      body: { status: 'oplacone', notatkaWewnetrzna: 'Odbiór osobisty w piątek.' },
    })
    expect(odp.status).toBe(200)
    const po = await odczytaj(z.id)
    expect(po.notatkaWewnetrzna).toBe('Odbiór osobisty w piątek.')
    expect(po.status).toBe('oczekuje-na-platnosc')
    expect(po.historia ?? []).toHaveLength(0)
  })

  it('stara wartość przesyłki spoza wzoru nie blokuje zapisu notatki; nowa jest odrzucana', async () => {
    const z = await zamowienieGoscia(payload)
    await payload.db.updateOne({
      collection: 'orders',
      id: z.id,
      data: { przesylka: { przewoznik: 'DPD <stary>', numer: 'A#1' } },
    })
    const zapis = (body: Record<string, unknown>) =>
      rest('PATCH', `/orders/${z.id}`, { token: tokenAdmina, body })
    const notatka = await zapis({
      notatkaWewnetrzna: 'Sprawdzić numer.',
      przesylka: { przewoznik: 'DPD <stary>', numer: 'A#1' },
    })
    expect(notatka.status).toBe(200)
    expect((await odczytaj(z.id)).notatkaWewnetrzna).toBe('Sprawdzić numer.')
    expect((await zapis({ przesylka: { przewoznik: 'DPD <nowy>', numer: 'A#1' } })).status).toBe(
      400,
    )
  })

  it('opłaconego zamówienia nie anuluje zapis REST (wyścig z webhookiem): stan, historia, bez e-maila', async () => {
    const z = await zamowienieGoscia(payload)
    expect((await przejscie(z.id, { na: 'oplacone' }, tokenAdmina)).status).toBe(200)
    const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    await rest('PATCH', `/orders/${z.id}`, { token: tokenAdmina, body: { status: 'anulowane' } })
    const po = await odczytaj(z.id)
    expect(po.status).toBe('oplacone')
    expect(po.historia).toHaveLength(1)
    expect(wysylka).not.toHaveBeenCalled()
    wysylka.mockRestore()
  })

  it('pola przesyłki odrzucają znaki spoza wzoru także przy zapisie REST', async () => {
    const z = await zamowienieGoscia(payload)
    const odp = await rest('PATCH', `/orders/${z.id}`, {
      token: tokenAdmina,
      body: { przesylka: { przewoznik: '<script>', numer: 'x\u0007y' } },
    })
    expect(odp.status).toBe(400)
    // Ta sama reguła numeru co przy przycisku „Wysłane”: za krótki numer też nie przejdzie.
    const krotki = await rest('PATCH', `/orders/${z.id}`, {
      token: tokenAdmina,
      body: { przesylka: { przewoznik: 'InPost', numer: 'abc' } },
    })
    expect(krotki.status).toBe(400)
    const po = await odczytaj(z.id)
    expect(po.przesylka?.przewoznik ?? null).toBeNull()
    expect(po.przesylka?.numer ?? null).toBeNull()
  })

  it('notatki wewnętrznej i historii nie widzi klient, do którego należy zamówienie', async () => {
    const klient = await kontoZTokenem('customer')
    const konto = await payload.find({
      collection: 'users',
      where: { email: { equals: klient.email } },
      limit: 1,
      overrideAccess: true,
    })
    const z = await zamowienieGoscia(payload)
    await payload.db.updateOne({
      collection: 'orders',
      id: z.id,
      data: { customer: konto.docs[0]!.id, notatkaWewnetrzna: 'tajne' },
    })
    await przejscie(z.id, { na: 'oplacone' }, tokenAdmina)
    const odp = await rest('GET', `/orders/${z.id}`, { token: klient.token })
    expect(odp.status).toBe(200)
    expect(odp.json.numer).toBe(z.numer)
    expect(odp.json).not.toHaveProperty('notatkaWewnetrzna')
    // Payload zostawia klucz tablicy, ale bez wpisów — treść historii nie wycieka.
    expect(odp.json.historia ?? []).toEqual([])
    expect(JSON.stringify(odp.json)).not.toContain(emailAdmina)
  })
})

describe('eksport CSV', () => {
  it('zawiera zamówienie, a uwagi klienta zaczynające się od „=” nie są formułą', async () => {
    const z = await zamowienieGoscia(payload, { uwagi: '=1+1 proszę o szybką wysyłkę' })
    const odp = await pobierzCsv('?status=oczekuje-na-platnosc', tokenAdmina)
    const bajty = new Uint8Array(await odp.arrayBuffer())
    // UTF-8 z BOM: bez niego Excel psuje polskie znaki.
    expect([...bajty.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    expect(BOM).toBe(String.fromCharCode(0xfeff))
    const csv = new TextDecoder('utf-8').decode(bajty)
    const wiersz = csv.split('\r\n').find((w) => w.includes(`"${z.numer}"`))
    expect(wiersz).toBeDefined()
    expect(wiersz).toContain('"\'=1+1 proszę o szybką wysyłkę"')
    expect(wiersz).toContain('"Czeka na płatność"')
    expect(wiersz).toContain('"135,99"')
    expect(wiersz).toContain('"KRA01M"')
    expect(wiersz).not.toMatch(/;"=/)
  })

  it('filtruje po stanie i dacie; zły filtr to 400', async () => {
    const z = await zamowienieGoscia(payload)
    const wyslane = await (await pobierzCsv('?status=wyslane', tokenAdmina)).text()
    expect(wyslane).not.toContain(`"${z.numer}"`)
    const przyszlosc = await (await pobierzCsv('?od=2099-01-01', tokenAdmina)).text()
    expect(przyszlosc.split('\r\n').filter(Boolean)).toHaveLength(1)

    expect((await pobierzCsv('?od=12.12.2026', tokenAdmina)).status).toBe(400)
    expect((await pobierzCsv('?od=2026-12-31&do=2026-01-01', tokenAdmina)).status).toBe(400)
    expect((await pobierzCsv('?status=zly', tokenAdmina)).status).toBe(400)
  })

  it('ponad limit wierszy: 400 z prośbą o zawężenie zakresu zamiast obciętego pliku', async () => {
    const liczenie = vi
      .spyOn(payload, 'count')
      .mockResolvedValueOnce({ totalDocs: MAKS_WIERSZY_EKSPORTU + 1 })
    const odp = await pobierzCsv('', tokenAdmina)
    liczenie.mockRestore()
    expect(odp.status).toBe(400)
    const tresc = (await odp.json()) as { blad?: string }
    expect(tresc.blad).toMatch(/zakres/i)
  })
})

describe('pulpit', () => {
  it('liczniki, kolejka druku i lista do obsłużenia odzwierciedlają zamówienia', async () => {
    const przed = await pobierzDanePulpitu(payload)
    const z = await zamowienieGoscia(payload)
    await przejscie(z.id, { na: 'oplacone' }, tokenAdmina)
    const po = await pobierzDanePulpitu(payload)

    const licznik = (dane: typeof po, klucz: string) =>
      dane.liczniki.find((l) => l.klucz === klucz)?.liczba ?? 0
    expect(licznik(po, 'do-druku')).toBe(licznik(przed, 'do-druku') + 1)
    expect(po.saZamowienia).toBe(true)
    expect(po.przychod[0]!.kwotaGrosze).toBe(przed.przychod[0]!.kwotaGrosze + (z.amount ?? 0))
    expect(po.kolejka.some((p) => p.nazwa === 'Wazon Spirala' && p.doDruku >= 1)).toBe(true)
    expect(po.filament.length).toBeGreaterThan(0)
    for (const l of po.liczniki) expect(l.adres).toMatch(/^\/admin\/collections\/orders\?where/)
  })

  it('zamówienie online czekające na płatność: w kafelku tak, na liście do obsłużenia nie — i pulpit to liczy', async () => {
    const przed = await pobierzDanePulpitu(payload)
    await zamowienieGoscia(payload, { platnosc: { dostawca: 'testowy' } })
    await zamowienieGoscia(payload)
    const po = await pobierzDanePulpitu(payload)

    const czeka = (dane: typeof po) => dane.liczniki.find((l) => l.klucz === 'czeka')?.liczba ?? 0
    expect(czeka(po)).toBe(czeka(przed) + 2)
    // Na liście przybywa tylko przelew; online czeka na operatora płatności.
    expect(po.doRuchuRazem).toBe(przed.doRuchuRazem + 1)
    expect(po.czekaOnline).toBe(przed.czekaOnline + 1)
  })
})

describe('historia w panelu', () => {
  it('nie powtarza źródła, gdy opis autora już się od niego zaczyna', () => {
    expect(ktoIZrodlo('dostawca płatności (testowy)', 'dostawca')).toBe(
      'dostawca płatności (testowy)',
    )
    expect(ktoIZrodlo('sprzedawca@example.com', 'panel')).toBe(
      'sprzedawca@example.com · Panel sprzedawcy',
    )
    expect(ktoIZrodlo('', 'system')).toBe('Sklep (automatycznie)')
    expect(ktoIZrodlo('ktoś', 'nieznane')).toBe('ktoś')
  })
})
