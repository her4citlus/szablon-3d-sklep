// @vitest-environment node
/**
 * Uwagi z przeglądu bezpieczeństwa (grudzień 2026): dane płatności w globalu ustawień tylko dla
 * administratora, brak formularzy wtyczki form-builder (usunięta), hasło z instalacji pod
 * obiema nazwami zmiennych, lista kontrolna panelu zgodna z `sprawdz-wdrozenie`.
 */
import { randomUUID } from 'crypto'
import { readFileSync } from 'node:fs'
import type { Payload } from 'payload'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { bladHasla } from '@/lib/bezpieczenstwo/hasla'
import { sprawdzProxy, sprawdzSrodowisko } from '@/lib/bezpieczenstwo/srodowisko.mjs'
import { zapytajZamowienie } from '@/lib/zamowienie/zapytania'
import { czyHasloZInstalacji } from '@/panel/bezpieczenstwo/hasloInstalacyjne'
import { sprawdzDaneAdministratora, utworzAdministratora } from '@/panel/instalacja/administrator'
import { zbudujListeKontrolna, type PunktListy } from '@/panel/pulpit/listaKontrolna'
import { rest, zalogujRest } from '../../helpers/rest'
import { administrator, payloadTestowy, zamowienieGoscia } from '../../helpers/zamowienia'

let payload: Payload
let tokenAdmina: string

const losoweIp = (): string =>
  `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.21`

beforeAll(async () => {
  payload = await payloadTestowy()
  const email = `przeglad-${randomUUID().slice(0, 8)}@test.local`
  const haslo = `Haslo-${randomUUID()}`
  await payload.create({
    collection: 'users',
    data: { email, password: haslo, roles: ['admin'] },
    overrideAccess: true,
  })
  tokenAdmina = await zalogujRest(email, haslo, losoweIp())
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('dane płatności w ustawieniach sklepu', () => {
  const RACHUNEK = 'PL61109010140000071219812874'

  beforeAll(async () => {
    await payload.updateGlobal({
      slug: 'ustawienia-sklepu',
      data: {
        platnosci: {
          odbiorca: 'Warstwa Perun Kowalski',
          numerRachunku: RACHUNEK,
          telefonBlik: '+48 600 100 200',
        },
      },
      overrideAccess: true,
    })
  })

  it('gość nie dostaje grupy platnosci, administrator dostaje', async () => {
    const gosc = await rest('GET', '/globals/ustawienia-sklepu?depth=0')
    expect(gosc.status).toBe(200)
    expect(gosc.json.nazwa).toEqual(expect.any(String))
    expect(gosc.json).not.toHaveProperty('platnosci')
    expect(JSON.stringify(gosc.json)).not.toContain(RACHUNEK)

    const admin = await rest('GET', '/globals/ustawienia-sklepu?depth=0', { token: tokenAdmina })
    expect((admin.json.platnosci as { numerRachunku?: string }).numerRachunku).toBe(RACHUNEK)
  })

  it('instrukcja przelewu po złożeniu zamówienia dalej zawiera rachunek i telefon BLIK', async () => {
    const z = await zamowienieGoscia(payload)
    const widok = await zapytajZamowienie(payload, z.id, { token: z.accessToken })
    expect(widok?.instrukcjaPrzelewu?.numerRachunku).toBe('PL61 1090 1014 0000 0712 1981 2874')
    expect(widok?.instrukcjaPrzelewu?.telefonBlik).toBe('+48 600 100 200')
  })
})

describe('form-builder', () => {
  // Wtyczkę usunięto (XII 2026): witryna nie miała formularzy, a jej kolekcje były otwartą
  // skrzynką na spam w bazie. Test pilnuje, żeby REST nie przyjmował już formularzy w ogóle.
  it('gość nie wyśle formularza przez REST: kolekcji formularzy nie ma', async () => {
    const slugi = payload.config.collections.map((k) => k.slug as string)
    expect(slugi).not.toContain('forms')
    expect(slugi).not.toContain('form-submissions')
    const gosc = await rest('POST', '/form-submissions', {
      body: { form: 1, submissionData: [{ field: 'email', value: 'x@y.pl' }] },
      naglowki: { 'x-forwarded-for': losoweIp() },
    })
    expect(gosc.status).toBe(404)
  })
})

describe('hasło z instalacji', () => {
  it('sprawdz-wdrozenie ostrzega o ADMIN_HASLO tak jak o SEED_ADMIN_PASSWORD, bez wartości', () => {
    const wartosc = `haslo-${randomUUID()}`
    const wyniki = sprawdzSrodowisko({
      NODE_ENV: 'production',
      PAYLOAD_SECRET: 'a'.repeat(40),
      NEXT_PUBLIC_SERVER_URL: 'https://sklep.example.pl',
      ADMIN_HASLO: wartosc,
    })
    expect(wyniki).toContainEqual(
      expect.objectContaining({ poziom: 'ostrzezenie', temat: 'ADMIN_HASLO' }),
    )
    expect(JSON.stringify(wyniki)).not.toContain(wartosc)
  })

  it('panel wykrywa konto z hasłem z ADMIN_HASLO', async () => {
    const haslo = `Instal-${randomUUID()}`
    const email = `admin-haslo-${randomUUID().slice(0, 8)}@test.local`
    vi.stubEnv('SEED_ADMIN_PASSWORD', '')
    vi.stubEnv('ADMIN_HASLO', haslo)
    await utworzAdministratora(payload, { email, haslo })
    const { docs } = await payload.find({
      collection: 'users',
      where: { email: { equals: email } },
      limit: 1,
      overrideAccess: true,
    })
    expect(await czyHasloZInstalacji(payload, docs[0]!.id)).toBe(true)
  })

  it('admin:utworz stosuje politykę haseł sklepu i jej komunikaty', () => {
    expect(sprawdzDaneAdministratora({ email: 'a@b.pl', haslo: 'password1234' })).toBe(
      bladHasla('password1234', 'a@b.pl'),
    )
    expect(
      sprawdzDaneAdministratora({ email: 'perun.kowalski@b.pl', haslo: 'perun.kowalski' }),
    ).toBe(bladHasla('perun.kowalski', 'perun.kowalski@b.pl'))
  })

  it('.env.example opisuje ADMIN_EMAIL, ADMIN_HASLO i PROBA_PRODUKCJI_LOKALNIE, bez PAYLOAD_PUBLIC_SERVER_URL', () => {
    const wzor = readFileSync('.env.example', 'utf8')
    for (const nazwa of ['ADMIN_EMAIL', 'ADMIN_HASLO', 'PROBA_PRODUKCJI_LOKALNIE']) {
      expect(wzor).toContain(nazwa)
    }
    expect(wzor).not.toMatch(/^PAYLOAD_PUBLIC_SERVER_URL=/m)
  })
})

describe('lista kontrolna panelu a rzeczywista konfiguracja', () => {
  const DOBRE = {
    PAYLOAD_SECRET: 'a'.repeat(40),
    NEXT_PUBLIC_SERVER_URL: 'https://sklep.example.pl',
    ZAUFANE_PROXY: '1',
    STRIPE_SECRET_KEY: '',
    STRIPE_WEBHOOK_SECRET: '',
    PLATNOSCI_TESTOWE: '',
    PLATNOSCI_TESTOWE_SEKRET: '',
  }

  async function lista(env: Record<string, string>): Promise<Map<string, PunktListy>> {
    for (const [nazwa, wartosc] of Object.entries({ ...DOBRE, ...env })) vi.stubEnv(nazwa, wartosc)
    const admin = await administrator(payload)
    const wynik = await zbudujListeKontrolna(payload, admin.id)
    return new Map(wynik.punkty.map((p) => [p.klucz, p]))
  }

  it('płatność testowa: tytuł zgodny ze stanem, wskazówka podaje flagę PLATNOSCI_TESTOWE=1', async () => {
    const wlaczona = await lista({
      PLATNOSCI_TESTOWE: '1',
      PLATNOSCI_TESTOWE_SEKRET: 's'.repeat(32),
    })
    const punkt = wlaczona.get('platnosc-testowa')!
    expect(punkt.stan).toBe('do-zrobienia')
    expect(punkt.tytul).toBe('Wyłącz płatność testową')
    expect(punkt.wskazowka).toContain('PLATNOSCI_TESTOWE=1')

    const wylaczona = await lista({})
    expect(wylaczona.get('platnosc-testowa')).toMatchObject({
      stan: 'gotowe',
      tytul: 'Płatność testowa wyłączona',
    })
  })

  it('produkcja: adres bez https, sekret krótki po trim, ZAUFANE_PROXY=0 za https, klucz sk_test_', async () => {
    const zle = await lista({
      NODE_ENV: 'production',
      NEXT_PUBLIC_SERVER_URL: 'http://sklep.example.pl',
      PAYLOAD_SECRET: `${' '.repeat(30)}${'a'.repeat(10)}`,
      ZAUFANE_PROXY: '0',
      STRIPE_SECRET_KEY: 'sk_test_abc',
      STRIPE_WEBHOOK_SECRET: 'whsec_abc',
    })
    expect(zle.get('adres')?.stan).toBe('do-zrobienia')
    expect(zle.get('sekret')?.stan).toBe('do-zrobienia')
    expect(zle.get('stripe')?.stan).toBe('do-zrobienia')

    const zaProxy = await lista({ NODE_ENV: 'production', ZAUFANE_PROXY: '0' })
    expect(zaProxy.get('proxy')?.stan).toBe('do-zrobienia')
    expect(zaProxy.get('proxy')?.wskazowka).toContain('ZAUFANE_PROXY')

    const dobre = await lista({
      NODE_ENV: 'production',
      STRIPE_SECRET_KEY: 'sk_live_abc',
      STRIPE_WEBHOOK_SECRET: 'whsec_abc',
    })
    for (const klucz of ['adres', 'sekret', 'proxy', 'stripe']) {
      expect(dobre.get(klucz)?.stan, klucz).toBe('gotowe')
    }
  })

  it('opisy mówią po ludzku; nazwy zmiennych i pliku .env są tylko we wskazówce na końcu', async () => {
    const TECHNICZNE = /\.env|[A-Z]{3,}_[A-Z_]+|webhook|SMTP|sk_(test|live)_/
    const zestawy: Record<string, string>[] = [
      {},
      { PLATNOSCI_TESTOWE: '1', PLATNOSCI_TESTOWE_SEKRET: 's'.repeat(32) },
      { STRIPE_WEBHOOK_SECRET: 'whsec_abc' },
      {
        NODE_ENV: 'production',
        NEXT_PUBLIC_SERVER_URL: 'http://sklep.example.pl',
        PAYLOAD_SECRET: 'a'.repeat(10),
        ZAUFANE_PROXY: '7',
        STRIPE_SECRET_KEY: 'sk_test_abc',
        STRIPE_WEBHOOK_SECRET: 'whsec_abc',
      },
      { NODE_ENV: 'production', STRIPE_SECRET_KEY: 'sk_live_abc' },
    ]
    const zWskazowka = new Set<string>()
    for (const env of zestawy) {
      for (const punkt of (await lista(env)).values()) {
        expect(punkt.tytul, punkt.klucz).not.toMatch(TECHNICZNE)
        expect(punkt.opis, punkt.klucz).not.toMatch(TECHNICZNE)
        if (punkt.stan === 'gotowe') expect(punkt.wskazowka, punkt.klucz).toBeUndefined()
        if (punkt.wskazowka) zWskazowka.add(punkt.klucz)
      }
    }
    for (const klucz of ['adres', 'proxy', 'sekret', 'stripe', 'platnosc-testowa', 'poczta']) {
      expect(zWskazowka, klucz).toContain(klucz)
    }
  })

  it('poza produkcją klucz sk_test_ jest w porządku, a ZAUFANE_PROXY to informacja', async () => {
    const proba = await lista({
      STRIPE_SECRET_KEY: 'sk_test_abc',
      STRIPE_WEBHOOK_SECRET: 'whsec_abc',
    })
    expect(proba.get('stripe')?.stan).toBe('gotowe')
    expect(proba.get('proxy')?.stan).toBe('informacja')
  })

  it('sam sekret webhooka Stripe bez klucza: do zrobienia; oba puste: informacja', async () => {
    expect((await lista({ STRIPE_WEBHOOK_SECRET: 'whsec_abc' })).get('stripe')?.stan).toBe(
      'do-zrobienia',
    )
    expect((await lista({})).get('stripe')?.stan).toBe('informacja')
  })

  it('wskazówka punktu proxy pochodzi z sprawdz-wdrozenie (zła wartość, za dużo pośredników)', async () => {
    for (const wartosc of ['7', '3']) {
      const env = { NODE_ENV: 'production', ZAUFANE_PROXY: wartosc }
      const punkt = (await lista(env)).get('proxy')!
      expect(punkt.stan).toBe('do-zrobienia')
      expect(punkt.wskazowka).toBe(sprawdzProxy({ ...DOBRE, ...env }).komunikat)
    }
  })

  it('klucz Stripe bez sekretu webhooka: do zrobienia w panelu i błąd w sprawdz-wdrozenie', async () => {
    const env = { NODE_ENV: 'production', STRIPE_SECRET_KEY: 'sk_live_abc' }
    expect((await lista(env)).get('stripe')?.stan).toBe('do-zrobienia')
    const wyniki = sprawdzSrodowisko({ ...DOBRE, ...env })
    expect(wyniki).toContainEqual(expect.objectContaining({ poziom: 'blad', temat: 'Stripe' }))
  })
})
