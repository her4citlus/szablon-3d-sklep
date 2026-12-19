// @vitest-environment node
/**
 * Porządki w koszykach zalogowanych klientów (`src/lib/porzadki.ts`): stare niezamówione koszyki
 * znikają, najnowszy koszyk klienta zostaje zawsze; pole `cart` klienta zwraca najnowszy koszyk.
 */
import { randomUUID } from 'crypto'
import type { Payload } from 'payload'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  DNI_PORZUCONEGO_KOSZYKA_KLIENTA,
  usunPorzuconeKoszyki,
  usunPorzuconeKoszykiKlientow,
  wykonajPorzadki,
} from '@/lib/porzadki'
import type { Cart, User } from '@/payload-types'
import { payloadTestowy, wariantWazonu24 } from '../../helpers/zamowienia'

let payload: Payload
const DZIEN = 24 * 60 * 60 * 1000
const poTerminie = () => Date.now() + (DNI_PORZUCONEGO_KOSZYKA_KLIENTA + 1) * DZIEN

beforeAll(async () => {
  payload = await payloadTestowy()
})

afterEach(() => {
  vi.restoreAllMocks()
})

async function nowyKlient(): Promise<User> {
  return payload.create({
    collection: 'users',
    data: {
      email: `koszyki-${randomUUID().slice(0, 8)}@test.local`,
      password: `Haslo-${randomUUID()}`,
      roles: ['customer'],
    },
    overrideAccess: true,
  })
}

async function koszykKlienta(
  klient: User,
  opcje: { pelny?: boolean; zamowiony?: boolean } = {},
): Promise<Cart> {
  const { produkt, wariant } = await wariantWazonu24(payload)
  return payload.create({
    collection: 'carts',
    data: {
      customer: klient.id,
      currency: 'PLN',
      items: opcje.pelny ? [{ product: produkt, variant: wariant, quantity: 1 }] : [],
      ...(opcje.zamowiony ? { purchasedAt: new Date().toISOString() } : {}),
    },
    overrideAccess: true,
    depth: 0,
  })
}

async function istniejace(ids: Cart['id'][]): Promise<Cart['id'][]> {
  const wynik = await payload.find({
    collection: 'carts',
    where: { id: { in: ids } },
    depth: 0,
    pagination: false,
    overrideAccess: true,
    select: {},
  })
  return wynik.docs.map((k) => k.id)
}

describe('porządki: koszyki zalogowanych klientów', () => {
  it('usuwa stare niezamówione koszyki (puste i z pozycjami), zostawia najnowszy i zamówione', async () => {
    const klient = await nowyKlient()
    const pusty = await koszykKlienta(klient)
    const zPozycjami = await koszykKlienta(klient, { pelny: true })
    const zamowiony = await koszykKlienta(klient, { pelny: true, zamowiony: true })
    const najnowszy = await koszykKlienta(klient)

    const usuniete = await usunPorzuconeKoszykiKlientow(payload, poTerminie())

    expect(usuniete).toBeGreaterThanOrEqual(2)
    const zostaly = await istniejace([pusty.id, zPozycjami.id, zamowiony.id, najnowszy.id])
    expect(zostaly).not.toContain(pusty.id)
    expect(zostaly).not.toContain(zPozycjami.id)
    expect(zostaly).toContain(zamowiony.id)
    expect(zostaly).toContain(najnowszy.id)
  })

  it('jedyny koszyk klienta zostaje, nawet stary i pusty', async () => {
    const klient = await nowyKlient()
    const jedyny = await koszykKlienta(klient)
    await usunPorzuconeKoszykiKlientow(payload, poTerminie())
    expect(await istniejace([jedyny.id])).toEqual([jedyny.id])
  })

  it('koszyki młodsze niż termin zostają', async () => {
    const klient = await nowyKlient()
    const starszy = await koszykKlienta(klient, { pelny: true })
    const nowszy = await koszykKlienta(klient)
    await usunPorzuconeKoszykiKlientow(payload, Date.now())
    expect(await istniejace([starszy.id, nowszy.id])).toHaveLength(2)
  })

  it('najnowszy koszyk zamówiony: starszy niezamówiony i tak znika (wtyczka wczytuje najnowszy)', async () => {
    const klient = await nowyKlient()
    const stary = await koszykKlienta(klient)
    const zamowiony = await koszykKlienta(klient, { pelny: true, zamowiony: true })
    await usunPorzuconeKoszykiKlientow(payload, poTerminie())
    expect(await istniejace([stary.id, zamowiony.id])).toEqual([zamowiony.id])
  })

  it('błąd kroku koszyków klientów nie zatrzymuje pozostałych porządków', async () => {
    const find = payload.find.bind(payload)
    vi.spyOn(payload, 'find').mockImplementation(((argumenty: Parameters<Payload['find']>[0]) => {
      if (JSON.stringify(argumenty.where ?? {}).includes('"customer":{"exists":true}')) {
        return Promise.reject(new Error('awaria bazy'))
      }
      return find(argumenty)
    }) as Payload['find'])
    const blad = vi.spyOn(payload.logger, 'error').mockImplementation(() => undefined)

    const wynik = await wykonajPorzadki(payload, Date.now())

    expect(wynik.koszykiKlientow).toBe(0)
    expect(typeof wynik.przelewy).toBe('number')
    expect(typeof wynik.koszyki).toBe('number')
    expect(JSON.stringify(blad.mock.calls)).toContain('koszyki klientów')
  })
})

/** Rozmiary paczek `find` na koszykach-kandydatach (zapytania z `purchasedAt exists:false`). */
function sledzPaczkiKandydatow(): number[] {
  const paczki: number[] = []
  const find = payload.find.bind(payload)
  vi.spyOn(payload, 'find').mockImplementation(((argumenty: Parameters<Payload['find']>[0]) => {
    const where = JSON.stringify(argumenty.where ?? {})
    if (argumenty.collection === 'carts' && where.includes('"purchasedAt":{"exists":false}')) {
      paczki.push(argumenty.limit ?? -1)
    }
    return find(argumenty)
  }) as Payload['find'])
  return paczki
}

describe('porządki: więcej kandydatów niż jedna paczka', () => {
  it('chronione koszyki z pierwszej paczki nie blokują usuwania dalszych', async () => {
    // Kilku klientów z jedynym (więc chronionym) starym koszykiem, utworzonych PRZED celem.
    for (let i = 0; i < 3; i++) await koszykKlienta(await nowyKlient())
    const klient = await nowyKlient()
    const zbedny = await koszykKlienta(klient, { pelny: true })
    const najnowszy = await koszykKlienta(klient)
    const paczki = sledzPaczkiKandydatow()

    await usunPorzuconeKoszykiKlientow(payload, poTerminie(), { paczka: 2, maksObrotow: 10_000 })

    expect(await istniejace([zbedny.id, najnowszy.id])).toEqual([najnowszy.id])
    expect(paczki.length).toBeGreaterThan(1)
    expect(paczki.every((limit) => limit === 2)).toBe(true)
  })

  it('porzucone koszyki gości: też stronicowane do końca', async () => {
    const goscia = await payload.create({
      collection: 'carts',
      data: { currency: 'PLN', items: [] },
      overrideAccess: true,
      depth: 0,
    })
    const paczki = sledzPaczkiKandydatow()
    await usunPorzuconeKoszyki(payload, poTerminie(), { paczka: 1, maksObrotow: 10_000 })
    expect(await istniejace([goscia.id])).toEqual([])
    expect(paczki.every((limit) => limit === 1)).toBe(true)
  })

  it('górna granica obrotów: przerwanie z ostrzeżeniem w logu, nie po cichu', async () => {
    const klient = await nowyKlient()
    await koszykKlienta(klient)
    await koszykKlienta(klient)
    await koszykKlienta(klient)
    const ostrzezenie = vi.spyOn(payload.logger, 'warn').mockImplementation(() => undefined)

    await usunPorzuconeKoszykiKlientow(payload, poTerminie(), { paczka: 1, maksObrotow: 1 })

    expect(ostrzezenie).toHaveBeenCalled()
    expect(JSON.stringify(ostrzezenie.mock.calls)).toContain('koszyk')
  })
})

describe('porządki: usunięcie sprawdza warunki jeszcze raz', () => {
  /** Między wyborem kandydatów a usunięciem koszyk zostaje zamówiony (sprawdzanie zamówień). */
  function zamowWTrakcie(cel: Cart['id']): void {
    const find = payload.find.bind(payload)
    vi.spyOn(payload, 'find').mockImplementation((async (
      argumenty: Parameters<Payload['find']>[0],
    ) => {
      const where = JSON.stringify(argumenty.where ?? {})
      if (
        argumenty.collection === 'orders' &&
        where.includes(`"koszyk":{"in":[`) &&
        where.includes(String(cel))
      ) {
        await payload.update({
          collection: 'carts',
          id: cel,
          data: { purchasedAt: new Date().toISOString() },
          overrideAccess: true,
          depth: 0,
        })
      }
      return find(argumenty)
    }) as Payload['find'])
  }

  it('koszyk klienta zamówiony w trakcie porządków zostaje', async () => {
    const klient = await nowyKlient()
    const cel = await koszykKlienta(klient, { pelny: true })
    await koszykKlienta(klient)
    zamowWTrakcie(cel.id)
    await usunPorzuconeKoszykiKlientow(payload, poTerminie())
    expect(await istniejace([cel.id])).toEqual([cel.id])
  })

  it('koszyk gościa zamówiony w trakcie porządków zostaje', async () => {
    const cel = await payload.create({
      collection: 'carts',
      data: { currency: 'PLN', items: [] },
      overrideAccess: true,
      depth: 0,
    })
    zamowWTrakcie(cel.id)
    await usunPorzuconeKoszyki(payload, poTerminie())
    expect(await istniejace([cel.id])).toEqual([cel.id])
  })
})

describe('pole `cart` klienta (join)', () => {
  it('pierwszy dokument to najnowszy koszyk, a lista nie ciągnie wszystkich koszyków', async () => {
    const klient = await nowyKlient()
    await koszykKlienta(klient)
    await koszykKlienta(klient, { pelny: true })
    const najnowszy = await koszykKlienta(klient)

    const zKoszykami = await payload.findByID({
      collection: 'users',
      id: klient.id,
      depth: 0,
      overrideAccess: true,
    })
    const docs = zKoszykami.cart?.docs ?? []
    const pierwszy = docs[0]
    expect(typeof pierwszy === 'object' ? pierwszy?.id : pierwszy).toBe(najnowszy.id)
    expect(docs).toHaveLength(1)
    expect(zKoszykami.cart?.hasNextPage).toBe(true)
  })
})
