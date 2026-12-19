// @vitest-environment node
/**
 * Opinie kupujących: `POST /api/zamowienie/:id/opinia` (token zamówienia, stan „wysłane”, jedna
 * opinia na produkt, walidacja, limit prób), dostęp do kolekcji `opinie` przez REST (odczyt tylko
 * „widocznych” i bez zamówienia, tworzenie tylko przez endpoint, zmiana i usuwanie tylko
 * administrator), odczyt dla witryny i link „Oceń zakup” w e-mailu o wysyłce.
 */
import { randomUUID } from 'crypto'
import type { Payload } from 'payload'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { wyczyscLimity } from '@/lib/bezpieczenstwo/limitProb'
import { zapytajOceneZamowienia, zapytajOpinieProduktu } from '@/lib/opinie/odczyt'
import { wykonajPrzejscie } from '@/panel/zamowienie/przejscie'
import type { Opinia, Order, User } from '@/payload-types'
import { rest, zalogujRest } from '../../helpers/rest'
import {
  administrator,
  payloadTestowy,
  wariantWazonu24,
  zamowienieGoscia,
} from '../../helpers/zamowienia'

let payload: Payload
let admin: User
let tokenAdmina: string
let produktWazonu: number

const losoweIp = (): string =>
  `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.11`

const opinia = (id: number | string, body: unknown, opcje: { jwt?: string; ip?: string } = {}) =>
  rest('POST', `/zamowienie/${id}/opinia`, {
    body,
    token: opcje.jwt,
    naglowki: { 'x-forwarded-for': opcje.ip ?? losoweIp() },
  })

const poprawna = (z: Order, zmiany: Record<string, unknown> = {}) => ({
  token: z.accessToken,
  produkt: produktWazonu,
  ocena: 5,
  tresc: 'Wazon dotarł cały, druk bardzo równy.',
  podpis: 'Anna K.',
  ...zmiany,
})

async function kontoZTokenem(
  rola: 'admin' | 'customer',
): Promise<{ uzytkownik: User; jwt: string }> {
  const email = `${rola}-op-${randomUUID().slice(0, 8)}@test.local`
  const haslo = `Haslo-${randomUUID()}`
  const uzytkownik = await payload.create({
    collection: 'users',
    data: { email, password: haslo, roles: [rola] },
    overrideAccess: true,
  })
  return { uzytkownik, jwt: await zalogujRest(email, haslo, losoweIp()) }
}

async function przejdz(z: Order, na: string): Promise<void> {
  const wynik = await wykonajPrzejscie(payload, {
    zamowienieId: z.id,
    na,
    administrator: admin,
    przesylka:
      na === 'wyslane' ? { przewoznik: 'InPost', numer: '620012345678901234567890' } : undefined,
  })
  if (!wynik.ok) throw new Error(`Przejście na ${na}: ${wynik.komunikat}`)
}

/** Zamówienie gościa (przelew) doprowadzone do „wysłane”. */
async function wyslane(): Promise<Order> {
  const z = await zamowienieGoscia(payload)
  await przejdz(z, 'oplacone')
  await przejdz(z, 'wyslane')
  return payload.findByID({ collection: 'orders', id: z.id, depth: 0, overrideAccess: true })
}

async function opinieZamowienia(z: Order): Promise<Opinia[]> {
  const wynik = await payload.find({
    collection: 'opinie',
    where: { zamowienie: { equals: z.id } },
    depth: 0,
    overrideAccess: true,
  })
  return wynik.docs
}

async function opiniaWStanie(stan: Opinia['stan']): Promise<Opinia> {
  const z = await wyslane()
  const odp = await opinia(z.id, poprawna(z, { tresc: `Opinia w stanie ${stan}.` }))
  expect(odp.status).toBe(201)
  const [zapisana] = await opinieZamowienia(z)
  if (!zapisana) throw new Error('Opinia nie powstała.')
  if (stan === 'czeka') return zapisana
  return payload.update({
    collection: 'opinie',
    id: zapisana.id,
    data: { stan },
    overrideAccess: true,
    depth: 0,
  })
}

beforeAll(async () => {
  payload = await payloadTestowy()
  admin = await administrator(payload)
  tokenAdmina = (await kontoZTokenem('admin')).jwt
  produktWazonu = (await wariantWazonu24(payload)).produkt
})

beforeEach(() => {
  wyczyscLimity()
  vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('POST /api/zamowienie/:id/opinia — kupujący', () => {
  it('kupujący z tokenem po wysyłce zapisuje opinię; czeka na zatwierdzenie', async () => {
    const z = await wyslane()
    const odp = await opinia(
      z.id,
      poprawna(z, { tresc: ' Super\u0000 druk‮!\r\n\r\n\r\nPolecam ', podpis: 'anna k' }),
    )

    expect(odp.status).toBe(201)
    expect(odp.naglowki.get('cache-control')).toBe('no-store')
    expect(odp.json).toMatchObject({ rodzaj: 'zapisano', opinia: { ocena: 5, stan: 'czeka' } })
    const [zapisana] = await opinieZamowienia(z)
    expect(zapisana).toMatchObject({
      produkt: produktWazonu,
      zamowienie: z.id,
      ocena: 5,
      tresc: 'Super druk!\n\nPolecam',
      podpis: 'Anna K.',
      stan: 'czeka',
    })
  })

  it('zalogowany właściciel zamówienia może wystawić opinię bez tokenu', async () => {
    const { uzytkownik, jwt } = await kontoZTokenem('customer')
    const z = await wyslane()
    await payload.update({
      collection: 'orders',
      id: z.id,
      data: { customer: uzytkownik.id },
      overrideAccess: true,
      context: { disableRevalidate: true },
    })
    const odp = await opinia(z.id, poprawna(z, { token: undefined }), { jwt })
    expect(odp.status).toBe(201)
  })

  it('druga opinia o tym samym produkcie z tego samego zamówienia → 409', async () => {
    const z = await wyslane()
    expect((await opinia(z.id, poprawna(z))).status).toBe(201)
    const druga = await opinia(z.id, poprawna(z, { ocena: 1, tresc: 'Zmieniam zdanie.' }))
    expect(druga.status).toBe(409)
    expect(druga.json).toMatchObject({ rodzaj: 'blad', status: 409 })
    expect(await opinieZamowienia(z)).toHaveLength(1)
  })

  it.each(['oczekuje-na-platnosc', 'oplacone', 'w-druku'])(
    'zamówienie w stanie „%s” (przed wysyłką) → 409',
    async (stan) => {
      const z = await zamowienieGoscia(payload)
      if (stan !== 'oczekuje-na-platnosc') await przejdz(z, 'oplacone')
      if (stan === 'w-druku') await przejdz(z, 'w-druku')
      const odp = await opinia(z.id, poprawna(z))
      expect(odp.status).toBe(409)
      expect(await opinieZamowienia(z)).toHaveLength(0)
    },
  )

  it('cudze zamówienie: token innego zamówienia, brak tokenu, inny klient → 404 bez zapisu', async () => {
    const z = await wyslane()
    const inne = await wyslane()
    const { jwt: obcy } = await kontoZTokenem('customer')

    const zlyToken = await opinia(z.id, poprawna(z, { token: inne.accessToken }))
    const bezTokenu = await opinia(z.id, poprawna(z, { token: undefined }))
    const innyKlient = await opinia(z.id, poprawna(z, { token: undefined }), { jwt: obcy })
    const zgadywany = await opinia(z.id, poprawna(z, { token: randomUUID() }))

    for (const odp of [zlyToken, bezTokenu, innyKlient, zgadywany]) {
      expect(odp.status).toBe(404)
      expect(odp.json).toMatchObject({ rodzaj: 'blad', status: 404 })
    }
    expect(await opinieZamowienia(z)).toHaveLength(0)
  })

  it('administrator bez tokenu nie wystawia opinii za klienta → 404', async () => {
    const z = await wyslane()
    expect(
      (await opinia(z.id, poprawna(z, { token: undefined }), { jwt: tokenAdmina })).status,
    ).toBe(404)
  })

  it('nieistniejące zamówienie i zły identyfikator → 404', async () => {
    const z = await wyslane()
    expect((await opinia(99_999_999, poprawna(z))).status).toBe(404)
    expect((await opinia('abc', poprawna(z))).status).toBe(404)
  })

  it('produkt spoza zamówienia → 404', async () => {
    const z = await wyslane()
    const inne = await payload.find({
      collection: 'products',
      where: { id: { not_equals: produktWazonu } },
      limit: 1,
      depth: 0,
    })
    const odp = await opinia(z.id, poprawna(z, { produkt: inne.docs[0]?.id }))
    expect(odp.status).toBe(404)
    expect((await opinia(z.id, poprawna(z, { produkt: { id: produktWazonu } }))).status).toBe(404)
  })

  it.each([
    ['ocena 6', { ocena: 6 }, 'ocena'],
    ['ocena 4.5', { ocena: 4.5 }, 'ocena'],
    ['ocena jako tekst', { ocena: '5' }, 'ocena'],
    ['treść 601 znaków', { tresc: 'a'.repeat(601) }, 'tresc'],
    ['treść z samych znaków sterujących', { tresc: '\u0000\u0007​' }, 'tresc'],
    ['pełne nazwisko w podpisie', { podpis: 'Anna Kowalska' }, 'podpis'],
  ])('%s → 400 z błędem pola', async (_opis, zmiany, pole) => {
    const z = await wyslane()
    const odp = await opinia(z.id, poprawna(z, zmiany))
    expect(odp.status).toBe(400)
    expect(odp.json).toMatchObject({ rodzaj: 'bledy' })
    expect((odp.json.bledy as Record<string, string>)[pole]).toBeTruthy()
    expect(await opinieZamowienia(z)).toHaveLength(0)
  })

  it('nie-JSON i tablica → 400', async () => {
    const z = await wyslane()
    expect((await opinia(z.id, [1, 2])).status).toBe(400)
    const surowe = await rest('POST', `/zamowienie/${z.id}/opinia`, {
      naglowki: { 'content-type': 'application/json', 'x-forwarded-for': losoweIp() },
    })
    expect(surowe.status).toBe(400)
  })

  it('limit prób z jednego adresu → 429 z Retry-After (liczą się też złe tokeny)', async () => {
    const z = await wyslane()
    const ip = losoweIp()
    for (let i = 0; i < 10; i += 1) {
      expect((await opinia(z.id, poprawna(z, { token: 'zly' }), { ip })).status).toBe(404)
    }
    const odp = await opinia(z.id, poprawna(z), { ip })
    expect(odp.status).toBe(429)
    expect(Number(odp.naglowki.get('retry-after'))).toBeGreaterThan(0)
    expect(await opinieZamowienia(z)).toHaveLength(0)
  })
})

describe('POST /api/zamowienie/:id/opinia — limit a udane zapisy', () => {
  it('zapisana opinia nie zjada limitu (zamówienie na wiele produktów)', async () => {
    const z = await wyslane()
    const ip = losoweIp()
    expect((await opinia(z.id, poprawna(z), { ip })).status).toBe(201)
    for (let i = 0; i < 10; i += 1) {
      expect((await opinia(z.id, poprawna(z, { token: 'zly' }), { ip })).status).toBe(404)
    }
    expect((await opinia(z.id, poprawna(z, { token: 'zly' }), { ip })).status).toBe(429)
  })
})

describe('REST /api/opinie — dostęp', () => {
  it('gość czyta tylko opinie widoczne i bez pola zamówienia', async () => {
    const czeka = await opiniaWStanie('czeka')
    const ukryta = await opiniaWStanie('ukryta')
    const widoczna = await opiniaWStanie('widoczna')

    const lista = await rest('GET', '/opinie?limit=1000&depth=0')
    expect(lista.status).toBe(200)
    const docs = lista.json.docs as Record<string, unknown>[]
    const id = docs.map((d) => d.id)
    expect(id).toContain(widoczna.id)
    expect(id).not.toContain(czeka.id)
    expect(id).not.toContain(ukryta.id)
    expect(docs.every((d) => d.stan === 'widoczna' && !('zamowienie' in d))).toBe(true)

    expect((await rest('GET', `/opinie/${czeka.id}`)).status).toBe(404)
    expect((await rest('GET', `/opinie/${ukryta.id}`)).status).toBe(404)
    const pojedyncza = await rest('GET', `/opinie/${widoczna.id}?depth=0`)
    expect(pojedyncza.status).toBe(200)
    expect(pojedyncza.json).not.toHaveProperty('zamowienie')

    // Wprost zadany filtr stanu nie omija reguły odczytu.
    const filtr = await rest('GET', '/opinie?where[stan][equals]=czeka&depth=0')
    expect((filtr.json.docs as unknown[] | undefined) ?? []).toHaveLength(0)
  })

  it('gość nie wyszuka opinii po zamówieniu (pole ukryte)', async () => {
    const widoczna = await opiniaWStanie('widoczna')
    const zamowienieId =
      typeof widoczna.zamowienie === 'object' ? widoczna.zamowienie.id : widoczna.zamowienie
    const odp = await rest('GET', `/opinie?where[zamowienie][equals]=${zamowienieId}&depth=0`)
    const docs = (odp.json.docs as unknown[] | undefined) ?? []
    expect(odp.status === 200 ? docs : []).toHaveLength(0)
  })

  it('klient widzi to samo co gość; administrator widzi wszystko z zamówieniem', async () => {
    const czeka = await opiniaWStanie('czeka')
    const { jwt } = await kontoZTokenem('customer')
    expect((await rest('GET', `/opinie/${czeka.id}`, { token: jwt })).status).toBe(404)
    const adminOdp = await rest('GET', `/opinie/${czeka.id}?depth=0`, { token: tokenAdmina })
    expect(adminOdp.status).toBe(200)
    expect(adminOdp.json).toMatchObject({ stan: 'czeka', zamowienie: czeka.zamowienie })
  })

  it('tworzenie przez REST odrzucone dla gościa, klienta i administratora', async () => {
    const z = await wyslane()
    const { jwt } = await kontoZTokenem('customer')
    const dane = {
      produkt: produktWazonu,
      zamowienie: z.id,
      ocena: 5,
      tresc: 'Podrobiona opinia.',
      podpis: 'Perun',
      stan: 'widoczna',
    }
    for (const token of [undefined, jwt, tokenAdmina]) {
      expect((await rest('POST', '/opinie', { body: dane, token })).status).toBe(403)
    }
    expect(await opinieZamowienia(z)).toHaveLength(0)
  })

  it('zmiana i usuwanie: tylko administrator; treści klienta nie zmienia nawet on', async () => {
    const czeka = await opiniaWStanie('czeka')
    const { jwt } = await kontoZTokenem('customer')

    for (const token of [undefined, jwt]) {
      expect(
        (await rest('PATCH', `/opinie/${czeka.id}`, { body: { stan: 'widoczna' }, token })).status,
      ).toBe(403)
      expect((await rest('DELETE', `/opinie/${czeka.id}`, { token })).status).toBe(403)
    }

    const zmiana = await rest('PATCH', `/opinie/${czeka.id}`, {
      body: { stan: 'widoczna', odpowiedz: ' Dziękujemy!\u0007 ', tresc: 'Zmieniona', ocena: 1 },
      token: tokenAdmina,
    })
    expect(zmiana.status).toBe(200)
    const po = await payload.findByID({ collection: 'opinie', id: czeka.id, overrideAccess: true })
    expect(po).toMatchObject({
      stan: 'widoczna',
      odpowiedz: 'Dziękujemy!',
      tresc: czeka.tresc,
      ocena: czeka.ocena,
    })

    expect((await rest('DELETE', `/opinie/${czeka.id}`, { token: tokenAdmina })).status).toBe(200)
  })
})

describe('odczyt dla witryny', () => {
  it('strona produktu: tylko widoczne opinie, średnia i liczba z widocznych', async () => {
    const przed = await zapytajOpinieProduktu(payload, produktWazonu, 1000)
    const czeka = await opiniaWStanie('czeka')
    const widoczna = await opiniaWStanie('widoczna')
    const po = await zapytajOpinieProduktu(payload, produktWazonu, 1000)

    expect(po.liczba).toBe(przed.liczba + 1)
    expect(po.opinie.map((o) => o.id)).toContain(widoczna.id)
    expect(po.opinie.map((o) => o.id)).not.toContain(czeka.id)
    expect(po.srednia).toBeGreaterThanOrEqual(1)
    expect(po.srednia).toBeLessThanOrEqual(5)
    expect(po.opinie[0]).not.toHaveProperty('zamowienie')
  })

  it('sekcja „Oceń zakup”: tylko z tokenem i po wysyłce; pokazuje wystawione opinie', async () => {
    const przedWysylka = await zamowienieGoscia(payload)
    expect(
      await zapytajOceneZamowienia(payload, String(przedWysylka.id), {
        token: przedWysylka.accessToken,
      }),
    ).toBeNull()

    const z = await wyslane()
    expect(await zapytajOceneZamowienia(payload, String(z.id), { token: 'zly' })).toBeNull()
    const ocena = await zapytajOceneZamowienia(payload, String(z.id), { token: z.accessToken })
    expect(ocena).toMatchObject({
      podpisDomyslny: 'Anna T.',
      pozycje: [{ produktId: produktWazonu, opinia: null }],
    })

    await opinia(z.id, poprawna(z, { ocena: 4 }))
    const po = await zapytajOceneZamowienia(payload, String(z.id), { token: z.accessToken })
    expect(po?.pozycje[0]?.opinia).toEqual({ ocena: 4, stan: 'czeka' })
  })
})

describe('e-mail o wysyłce', () => {
  it('zawiera odnośnik „Oceń zakup” do sekcji opinii na stronie zamówienia', async () => {
    const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    const z = await zamowienieGoscia(payload)
    await przejdz(z, 'oplacone')
    wysylka.mockClear()
    await przejdz(z, 'wyslane')

    const tekst = String((wysylka.mock.calls[0]?.[0] as { text?: string } | undefined)?.text ?? '')
    const token = encodeURIComponent(z.accessToken ?? '')
    expect(tekst).toContain('Oceń zakup')
    expect(tekst).toContain(`/zamowienie/${z.id}?token=${token}#ocen-zakup`)
  })
})
