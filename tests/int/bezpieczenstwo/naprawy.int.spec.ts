// @vitest-environment node
/**
 * Naprawy z audytu bez testów audytora i uzupełnienia: koszyk (A-02), adres klienta bez proxy (A-07),
 * warianty (A-08), limity zamówień i automatyczne anulowanie przelewów (A-11), pola niezmienne
 * (A-14), dostawca testowy (A-15), GraphQL wyłączony (A-19), kontrole startu (A-09, wdrożenie),
 * porządki w koszykach.
 */
import { randomUUID } from 'crypto'
import { readFileSync } from 'node:fs'
import { NextRequest } from 'next/server'
import type { Payload, PayloadRequest } from 'payload'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import config from '@/payload.config'
import { GRAPHQL_POST } from '@payloadcms/next/routes'
import {
  KOMUNIKAT_LIMITU,
  LIMITY,
  NAGLOWEK_ADRESU_POLACZENIA,
  adresKlienta,
  sprawdzLimit,
  wyczyscLimity,
} from '@/lib/bezpieczenstwo/limitProb'
import {
  bledyStartuProdukcji,
  czyDostawcaTestowyDozwolony,
  liczbaZaufanychProxy,
  sprawdzSrodowisko,
  wymagajBezpiecznegoSrodowiska,
} from '@/lib/bezpieczenstwo/srodowisko.mjs'
import { anulujNieoplaconePrzelewy, dniNaWplate, usunPorzuconeKoszyki } from '@/lib/porzadki'
import { obsluzZamowienie } from '@/lib/zamowienie/endpoint'
import { MAKS_CIALO_JSON, proxy } from '@/proxy'
import { rest, zalogujRest } from '../../helpers/rest'
import {
  daneZamowienia,
  koszykGoscia,
  payloadTestowy,
  wariantWazonu24,
  zamowienieGoscia,
} from '../../helpers/zamowienia'

let payload: Payload
let licznikIp = 0
const noweIp = () => `192.0.2.${++licznikIp}`
const DZIEN = 24 * 60 * 60 * 1000

beforeAll(async () => {
  payload = await payloadTestowy()
})

beforeEach(() => {
  wyczyscLimity()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

async function tokenAdministratora(): Promise<string> {
  const email = `adm-${randomUUID().slice(0, 8)}@test.local`
  const haslo = `Admin-${randomUUID()}`
  await payload.create({
    collection: 'users',
    data: { email, password: haslo, roles: ['admin'] },
    overrideAccess: true,
  })
  return zalogujRest(email, haslo, noweIp())
}

describe('A-02 koszyk gościa', () => {
  it('ilość spoza 1–99 na pozycji: 400', async () => {
    const { produkt, wariant } = await wariantWazonu24(payload)
    const odp = await rest('POST', '/carts', {
      body: { items: [{ product: produkt, variant: wariant, quantity: 1000 }], currency: 'PLN' },
      naglowki: { 'x-forwarded-for': noweIp() },
    })
    expect(odp.status).toBe(400)
  })

  it('add-item nie przekroczy limitu ilości w istniejącym koszyku', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload, 98)
    const { produkt, wariant } = await wariantWazonu24(payload)
    const odp = await rest('POST', `/carts/${koszyk.id}/add-item`, {
      body: { item: { product: produkt, variant: wariant }, quantity: 5, secret: sekret },
      naglowki: { 'x-forwarded-for': noweIp() },
    })
    expect(odp.status).not.toBe(200)
    const poZmianie = await payload.findByID({ collection: 'carts', id: koszyk.id, depth: 0 })
    expect(poZmianie.items?.[0]?.quantity).toBe(98)
  })

  it('endpointy wtyczki (add-item) liczą limit zmian na adres klienta, nie wspólnie', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload)
    const { produkt, wariant } = await wariantWazonu24(payload)
    const dodaj = (ip: string) =>
      rest('POST', `/carts/${koszyk.id}/add-item`, {
        body: { item: { product: produkt, variant: wariant }, quantity: 1, secret: sekret },
        naglowki: { 'x-forwarded-for': ip },
      })
    const zablokowany = noweIp()
    for (let i = 0; i < LIMITY.koszykZmiana.limit; i++) sprawdzLimit('koszykZmiana', zablokowany)
    expect((await dodaj(zablokowany)).status).toBe(429)
    expect((await dodaj(noweIp())).status).toBe(200)
    expect(sprawdzLimit('koszykZmiana', 'nieznany').dozwolone).toBe(true)
  })

  it('limit nowych koszyków z jednego adresu: 429', async () => {
    const ip = noweIp()
    for (let i = 0; i < LIMITY.koszykNowy.limit; i++) sprawdzLimit('koszykNowy', ip)
    const { produkt, wariant } = await wariantWazonu24(payload)
    const odp = await rest('POST', '/carts', {
      body: { items: [{ product: produkt, variant: wariant, quantity: 1 }], currency: 'PLN' },
      naglowki: { 'x-forwarded-for': ip },
    })
    expect(odp.status).toBe(429)
  })

  it('proxy odrzuca za duże ciało (413) i przesył bez długości (411)', () => {
    const zadanie = (naglowki: Record<string, string>) =>
      new NextRequest('http://localhost:3210/api/carts', { method: 'POST', headers: naglowki })
    expect(proxy(zadanie({ 'content-length': String(MAKS_CIALO_JSON + 1) })).status).toBe(413)
    expect(proxy(zadanie({ 'transfer-encoding': 'chunked' })).status).toBe(411)
    expect(proxy(zadanie({ 'content-length': '200' })).headers.get('x-middleware-next')).toBe('1')
  })

  it('porządki usuwają porzucone koszyki gości, ale nie te powiązane z zamówieniem', async () => {
    const { koszyk: porzucony } = await koszykGoscia(payload)
    const zamowienie = await zamowienieGoscia(payload)
    const zamowiony =
      typeof zamowienie.koszyk === 'object' ? zamowienie.koszyk?.id : zamowienie.koszyk
    await usunPorzuconeKoszyki(payload, Date.now() + 31 * DZIEN)
    const zostal = await payload.find({
      collection: 'carts',
      where: { id: { in: [porzucony.id, zamowiony] } },
      depth: 0,
      overrideAccess: true,
    })
    const ids = zostal.docs.map((k) => k.id)
    expect(ids).not.toContain(porzucony.id)
    expect(ids).toContain(zamowiony)
  })
})

describe('A-07 adres klienta bez reverse proxy', () => {
  it('ZAUFANE_PROXY domyślnie 0: adres z połączenia, X-Forwarded-For ignorowany', () => {
    vi.stubEnv('ZAUFANE_PROXY', undefined as unknown as string)
    expect(liczbaZaufanychProxy()).toBe(0)
    const naglowki = new Headers({
      'x-forwarded-for': '203.0.113.50',
      'x-real-ip': '203.0.113.51',
      [NAGLOWEK_ADRESU_POLACZENIA]: '192.0.2.200',
    })
    expect(adresKlienta(naglowki)).toBe('192.0.2.200')
  })

  it('ZAUFANE_PROXY=1: adres z ostatniego wpisu X-Forwarded-For', () => {
    vi.stubEnv('ZAUFANE_PROXY', '1')
    expect(adresKlienta(new Headers({ 'x-forwarded-for': '1.1.1.1, 203.0.113.60' }))).toBe(
      '203.0.113.60',
    )
  })
})

describe('A-08 warianty', () => {
  it('opublikowany produkt: warianty widoczne publicznie', async () => {
    const { produkt } = await wariantWazonu24(payload)
    const odp = await rest('GET', `/variants?where[product][equals]=${produkt}&depth=0`)
    expect(odp.status).toBe(200)
    expect(odp.json.totalDocs).toBeGreaterThan(0)
  })
})

describe('A-11 limity zamówień i nieopłacone przelewy', () => {
  const zadanie = async (ip: string, email: string) => {
    const { koszyk, sekret } = await koszykGoscia(payload)
    const tresc = JSON.stringify(daneZamowienia({ id: koszyk.id, sekret }, { email }))
    return {
      payload,
      user: null,
      headers: new Headers({ 'x-forwarded-for': ip, 'Idempotency-Key': randomUUID() }),
      text: async () => tresc,
    } as unknown as PayloadRequest
  }

  it('najwyżej N zamówień na jeden adres e-mail w ciągu doby (także z różnych IP)', async () => {
    const email = `seria-${randomUUID().slice(0, 8)}@test.local`
    for (let i = 0; i < LIMITY.zamowienieEmail.limit; i++) {
      expect((await obsluzZamowienie(await zadanie(noweIp(), email))).status).toBe(201)
    }
    const odmowa = await obsluzZamowienie(await zadanie(noweIp(), email))
    expect(odmowa.status).toBe(429)
    const tresc = (await odmowa.json()) as { komunikat?: string }
    expect(JSON.stringify(tresc)).toContain(KOMUNIKAT_LIMITU)
    // Inny adres e-mail przechodzi.
    const inny = await obsluzZamowienie(
      await zadanie(noweIp(), `inny-${randomUUID().slice(0, 6)}@test.local`),
    )
    expect(inny.status).toBe(201)
  })

  it('równoległe zamówienia na jeden adres nie przeskoczą limitu', async () => {
    const email = `rownolegle-${randomUUID().slice(0, 8)}@test.local`
    const zadania = await Promise.all(
      Array.from({ length: LIMITY.zamowienieEmail.limit + 3 }, () => zadanie(noweIp(), email)),
    )
    const statusy = await Promise.all(zadania.map(async (z) => (await obsluzZamowienie(z)).status))
    expect(statusy.filter((s) => s === 201).length).toBe(LIMITY.zamowienieEmail.limit)
    expect(statusy.filter((s) => s === 429).length).toBe(3)
  })

  it('nieudane złożenie (błąd formularza) nie zużywa limitu adresu', async () => {
    const email = `bledne-${randomUUID().slice(0, 8)}@test.local`
    const ip = noweIp()
    const zle = {
      payload,
      user: null,
      headers: new Headers({ 'x-forwarded-for': ip, 'Idempotency-Key': randomUUID() }),
      text: async () => JSON.stringify({ email }),
    } as unknown as PayloadRequest
    for (let i = 0; i < LIMITY.zamowienieEmail.limit; i++)
      expect((await obsluzZamowienie(zle)).status).toBe(400)
    expect((await obsluzZamowienie(await zadanie(noweIp(), email))).status).toBe(201)
  })

  it('dobowy limit zamówień z jednego IP', async () => {
    const ip = noweIp()
    for (let i = 0; i < LIMITY.zamowienieIpDoba.limit; i++) sprawdzLimit('zamowienieIpDoba', ip)
    const odp = await obsluzZamowienie(
      await zadanie(ip, `ip-${randomUUID().slice(0, 6)}@test.local`),
    )
    expect(odp.status).toBe(429)
  })

  it('nieopłacony przelew po terminie: anulowane, znacznik, transakcja wygasła; admin może przywrócić', async () => {
    const zamowienie = await zamowienieGoscia(payload)
    expect(zamowienie.status).toBe('oczekuje-na-platnosc')
    const anulowane = await anulujNieoplaconePrzelewy(
      payload,
      Date.now() + (dniNaWplate() + 1) * DZIEN,
    )
    expect(anulowane).toBeGreaterThanOrEqual(1)
    const po = await payload.findByID({ collection: 'orders', id: zamowienie.id, depth: 0 })
    expect(po.status).toBe('anulowane')
    expect(po.anulowanoAutomatycznieO).toBeTruthy()
    const transakcje = await payload.find({
      collection: 'transactions',
      where: { order: { equals: zamowienie.id } },
      depth: 0,
    })
    expect(transakcje.docs.every((t) => t.status === 'expired')).toBe(true)

    const token = await tokenAdministratora()
    const wyslij = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    const przywroc = await rest('POST', `/panel/zamowienia/${zamowienie.id}/przejscie`, {
      body: { na: 'oplacone' },
      token,
    })
    expect(przywroc.status).toBe(200)
    const przywrocone = await payload.findByID({
      collection: 'orders',
      id: zamowienie.id,
      depth: 0,
    })
    expect(przywrocone.status).toBe('oplacone')
    const poPrzywroceniu = await payload.find({
      collection: 'transactions',
      where: { order: { equals: zamowienie.id } },
      depth: 0,
    })
    expect(poPrzywroceniu.docs.every((t) => t.status === 'succeeded')).toBe(true)
    expect(wyslij).toHaveBeenCalledWith(expect.objectContaining({ to: zamowienie.customerEmail }))
    // Znacznik jest zużyty: po kolejnym anulowaniu drugie przywrócenie jest niemożliwe.
    expect(przywrocone.anulowanoAutomatycznieO ?? null).toBeNull()
    const przejscie = (na: string) =>
      rest('POST', `/panel/zamowienia/${zamowienie.id}/przejscie`, { body: { na }, token })
    expect((await przejscie('anulowane')).status).toBe(200)
    expect((await przejscie('oplacone')).status).toBe(409)
  })

  it('błąd jednego kroku porządków nie zatrzymuje pozostałych skutków ani kolejnych zamówień', async () => {
    const pierwsze = await zamowienieGoscia(payload)
    const drugie = await zamowienieGoscia(payload)
    const oryginal = payload.update.bind(payload)
    const zapis = vi
      .spyOn(payload, 'update')
      .mockImplementation(((argumenty: { collection: string; id?: unknown }) =>
        argumenty.collection === 'orders' && argumenty.id === pierwsze.id
          ? Promise.reject(new Error('awaria zapisu'))
          : oryginal(
              argumenty as Parameters<typeof oryginal>[0],
            )) as unknown as typeof payload.update)
    const wyslij = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    const log = vi.spyOn(payload.logger, 'error')

    await anulujNieoplaconePrzelewy(payload, Date.now() + (dniNaWplate() + 1) * DZIEN)
    zapis.mockRestore()

    const odczyt = (id: number) => payload.findByID({ collection: 'orders', id, depth: 0 })
    const transakcje = await payload.find({
      collection: 'transactions',
      where: { order: { equals: pierwsze.id } },
      depth: 0,
    })
    expect((await odczyt(pierwsze.id)).status).toBe('anulowane')
    expect(transakcje.docs.every((t) => t.status === 'expired')).toBe(true)
    const koszyk = transakcje.docs[0]?.cart
    const idKoszyka = typeof koszyk === 'object' && koszyk ? koszyk.id : (koszyk as number)
    const zwolniony = await payload.findByID({ collection: 'carts', id: idKoszyka, depth: 0 })
    expect(zwolniony.purchasedAt ?? null).toBeNull()
    const tematy = wyslij.mock.calls.map(([w]) => (w as { subject?: string }).subject ?? '')
    expect(tematy).toContain(`Zamówienie ${pierwsze.numer} zostało anulowane`)
    const wpisy = log.mock.calls.map(([w]) => JSON.stringify(w))
    expect(wpisy.some((w) => w.includes(String(pierwsze.id)))).toBe(true)
    expect(wpisy.join()).not.toContain(pierwsze.customerEmail!)

    const poDrugim = await odczyt(drugie.id)
    expect(poDrugim.status).toBe('anulowane')
    expect(poDrugim.anulowanoAutomatycznieO).toBeTruthy()
    expect(poDrugim.historia?.at(-1)).toMatchObject({ na: 'anulowane', kto: 'sklep' })
  })

  it('anulowanego zamówienia bez znacznika nie da się przywrócić do „opłacone”', async () => {
    const zamowienie = await zamowienieGoscia(payload)
    const token = await tokenAdministratora()
    const przejscie = (na: string) =>
      rest('POST', `/panel/zamowienia/${zamowienie.id}/przejscie`, { body: { na }, token })
    expect((await przejscie('anulowane')).status).toBe(200)
    const odp = await przejscie('oplacone')
    expect(odp.status).toBe(409)
    const po = await payload.findByID({ collection: 'orders', id: zamowienie.id, depth: 0 })
    expect(po.status).toBe('anulowane')
  })
})

describe('A-14 kwoty i dane płatności niezmienne przez API', () => {
  it('administrator nie zmieni kwot, pozycji ani znacznika wpłaty zamówienia i transakcji', async () => {
    const zamowienie = await zamowienieGoscia(payload)
    const token = await tokenAdministratora()
    await rest('PATCH', `/orders/${zamowienie.id}`, {
      body: {
        amount: 1,
        kwotaPozycji: 1,
        items: [],
        platnosc: { dostawca: 'stripe', idPlatnosci: 'x' },
        wplataDoWyjasnienia: { kwotaGrosze: 5, otrzymanoO: new Date().toISOString() },
        anulowanoAutomatycznieO: new Date().toISOString(),
      },
      token,
    })
    const po = await payload.findByID({ collection: 'orders', id: zamowienie.id, depth: 0 })
    expect(po.amount).toBe(zamowienie.amount)
    expect(po.kwotaPozycji).toBe(zamowienie.kwotaPozycji)
    expect(po.items?.length).toBe(zamowienie.items?.length)
    expect(po.platnosc?.dostawca).toBe('przelew')
    expect(po.wplataDoWyjasnienia?.otrzymanoO ?? null).toBeNull()
    expect(po.anulowanoAutomatycznieO ?? null).toBeNull()

    const transakcja = (
      await payload.find({
        collection: 'transactions',
        where: { order: { equals: zamowienie.id } },
        depth: 0,
      })
    ).docs[0]!
    await rest('PATCH', `/transactions/${transakcja.id}`, {
      body: { amount: 1, status: 'succeeded', idPlatnosci: 'podmiana' },
      token,
    })
    const t = await payload.findByID({ collection: 'transactions', id: transakcja.id, depth: 0 })
    expect(t.amount).toBe(transakcja.amount)
    expect(t.status).toBe(transakcja.status)
    expect(t.idPlatnosci).toBe(transakcja.idPlatnosci)
  })
})

describe('A-15 dostawca testowy i serwer deweloperski', () => {
  it('tylko development/test z jawną flagą PLATNOSCI_TESTOWE=1', () => {
    expect(czyDostawcaTestowyDozwolony({ NODE_ENV: 'development', PLATNOSCI_TESTOWE: '1' })).toBe(
      true,
    )
    expect(czyDostawcaTestowyDozwolony({ NODE_ENV: 'test', PLATNOSCI_TESTOWE: '1' })).toBe(true)
    expect(czyDostawcaTestowyDozwolony({ NODE_ENV: 'development' })).toBe(false)
    expect(czyDostawcaTestowyDozwolony({ NODE_ENV: 'production', PLATNOSCI_TESTOWE: '1' })).toBe(
      false,
    )
    expect(czyDostawcaTestowyDozwolony({ NODE_ENV: 'staging', PLATNOSCI_TESTOWE: '1' })).toBe(false)
    expect(czyDostawcaTestowyDozwolony({ PLATNOSCI_TESTOWE: '1' })).toBe(false)
  })

  it('pnpm dev nasłuchuje tylko na 127.0.0.1', () => {
    const pakiet = JSON.parse(readFileSync('package.json', 'utf8')) as {
      scripts: Record<string, string>
    }
    expect(pakiet.scripts.dev).toMatch(/-H 127\.0\.0\.1/)
  })
})

describe('A-19 GraphQL wyłączony', () => {
  it('konfiguracja i endpoint: 404', async () => {
    const gotowa = await config
    expect(gotowa.graphQL?.disable).toBe(true)
    const odp = await GRAPHQL_POST(config)(
      new Request('http://localhost:3210/api/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: '{ Users { docs { email } } }' }),
      }),
    )
    expect(odp.status).toBe(404)
  })
})

describe('kontrole środowiska produkcyjnego (A-09, wdrożenie)', () => {
  const dobre = {
    NODE_ENV: 'production',
    PAYLOAD_SECRET: 'a'.repeat(40),
    NEXT_PUBLIC_SERVER_URL: 'https://sklep.example.pl',
    // Publiczny https bez jawnego ZAUFANE_PROXY zatrzymuje start.
    ZAUFANE_PROXY: '1',
  }

  it('poprawna konfiguracja przechodzi', () => {
    expect(bledyStartuProdukcji(dobre)).toEqual([])
    expect(() => wymagajBezpiecznegoSrodowiska(dobre)).not.toThrow()
  })

  it('zatrzymuje start: krótki sekret, adres localhost lub http, flaga dostawcy testowego', () => {
    expect(bledyStartuProdukcji({ ...dobre, PAYLOAD_SECRET: 'krotki' }).join()).toMatch(
      /PAYLOAD_SECRET/,
    )
    expect(
      bledyStartuProdukcji({ ...dobre, NEXT_PUBLIC_SERVER_URL: 'http://localhost:3210' }),
    ).not.toEqual([])
    expect(
      bledyStartuProdukcji({ ...dobre, NEXT_PUBLIC_SERVER_URL: 'http://sklep.example.pl' }),
    ).not.toEqual([])
    expect(bledyStartuProdukcji({ ...dobre, PLATNOSCI_TESTOWE: '1' })).not.toEqual([])
    expect(() => wymagajBezpiecznegoSrodowiska({ ...dobre, PAYLOAD_SECRET: '' })).toThrow(
      /PAYLOAD_SECRET/,
    )
  })

  it('próba produkcji na własnym komputerze dopuszcza adres lokalny; budowanie nie jest blokowane', () => {
    const lokalnie = {
      ...dobre,
      NEXT_PUBLIC_SERVER_URL: 'http://localhost:3210',
      PROBA_PRODUKCJI_LOKALNIE: '1',
    }
    expect(bledyStartuProdukcji(lokalnie)).toEqual([])
    const budowanie = { ...dobre, PAYLOAD_SECRET: '', NEXT_PHASE: 'phase-production-build' }
    expect(() => wymagajBezpiecznegoSrodowiska(budowanie)).not.toThrow()
  })

  it('lista kontrolna: Stripe bez sekretu webhooka to błąd; sekrety nie są wypisywane', () => {
    const sekret = 'b'.repeat(48)
    const wyniki = sprawdzSrodowisko({
      ...dobre,
      PAYLOAD_SECRET: sekret,
      STRIPE_SECRET_KEY: 'sk_live_xyz',
    })
    expect(wyniki.some((w) => w.poziom === 'blad' && /STRIPE/.test(w.temat + w.komunikat))).toBe(
      true,
    )
    expect(JSON.stringify(wyniki)).not.toContain(sekret)
    expect(JSON.stringify(wyniki)).not.toContain('sk_live_xyz')
  })
})
