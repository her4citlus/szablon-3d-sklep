// @vitest-environment node
/**
 * Kwoty w groszach a zapis przez API (z pominięciem formularza panelu): cena produktu, cena
 * dostawy, dopłata rozmiaru i próg darmowej dostawy nie przyjmą kwoty ujemnej ani ułamka grosza.
 * Pole ceny produktu nie wymaga już zaznaczenia „Włącz cenę w PLN”.
 */
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { payloadTestowy } from '../../helpers/zamowienia'

let payload: Payload
const utworzone: { collection: 'products' | 'dostawy' | 'variantOptions'; id: number }[] = []

beforeAll(async () => {
  payload = await payloadTestowy()
})

afterAll(async () => {
  for (const { collection, id } of utworzone.reverse()) {
    await payload.delete({ collection, id, overrideAccess: true }).catch(() => undefined)
  }
})

/** Komunikaty pól z `ValidationError` Payload (sam `message` ma tylko nazwy pól). */
async function bledyPol(zapis: Promise<unknown>): Promise<string> {
  try {
    await zapis
  } catch (blad) {
    const pola = (blad as { data?: { errors?: { message?: string }[] } }).data?.errors ?? []
    return pola.map((p) => p.message ?? '').join(' | ')
  }
  throw new Error('Zapis przeszedł, a miał zostać odrzucony.')
}

// Szkic produktu nie jest walidowany (wtyczka: autozapis szkiców), więc test publikuje produkt.
const nowyProdukt = (priceInPLN: unknown) =>
  payload.create({
    collection: 'products',
    data: {
      title: `Test ceny ${Date.now()}`,
      slug: `test-ceny-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      priceInPLN: priceInPLN as number,
      _status: 'published',
    },
    overrideAccess: true,
  })

describe('cena produktu', () => {
  it('cała liczba groszy zapisuje się bez zaznaczania przełącznika waluty', async () => {
    const produkt = await nowyProdukt(4950)
    utworzone.push({ collection: 'products', id: produkt.id })
    expect(produkt.priceInPLN).toBe(4950)
    expect(produkt.priceInPLNEnabled).toBe(true)
  })

  it('ujemna cena i ułamek grosza są odrzucane', async () => {
    expect(await bledyPol(nowyProdukt(-100))).toMatch(/ujemn/)
    expect(await bledyPol(nowyProdukt(49.5))).toMatch(/grosz/)
  })
})

describe('cena dostawy i dopłata rozmiaru', () => {
  it('dostawa: ujemna i ułamkowa cena odrzucona, całe grosze przyjęte', async () => {
    const dane = (cenaGrosze: number) => ({
      klucz: `test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      nazwa: 'Test',
      czas: '1 dzień',
      cenaGrosze,
    })
    expect(
      await bledyPol(
        payload.create({ collection: 'dostawy', data: dane(-1), overrideAccess: true }),
      ),
    ).toMatch(/ujemn/)
    expect(
      await bledyPol(
        payload.create({ collection: 'dostawy', data: dane(16.5), overrideAccess: true }),
      ),
    ).toMatch(/grosz/)
    const dobra = await payload.create({
      collection: 'dostawy',
      data: dane(1699),
      overrideAccess: true,
    })
    utworzone.push({ collection: 'dostawy', id: dobra.id })
    expect(dobra.cenaGrosze).toBe(1699)
  })

  it('dopłata rozmiaru: ułamek grosza odrzucony', async () => {
    const typy = await payload.find({ collection: 'variantTypes', limit: 1, overrideAccess: true })
    const typ = typy.docs[0]
    expect(typ).toBeDefined()
    const komunikat = await bledyPol(
      payload.create({
        collection: 'variantOptions',
        data: {
          label: 'Test',
          value: `test-${Date.now()}`,
          variantType: typ!.id,
          doplataGrosze: 30.25,
        },
        overrideAccess: true,
      }),
    )
    expect(komunikat).toMatch(/grosz/)
  })
})

describe('próg darmowej dostawy', () => {
  it('ułamek grosza odrzucony, poprzednia wartość zostaje', async () => {
    const przed = await payload.findGlobal({ slug: 'ustawienia-sklepu', overrideAccess: true })
    const zapisz = (darmowaDostawaOdGroszy: number) =>
      payload.updateGlobal({
        slug: 'ustawienia-sklepu',
        data: { darmowaDostawaOdGroszy },
        overrideAccess: true,
      })
    expect(await bledyPol(zapisz(250.5))).toMatch(/grosz/)
    expect(await bledyPol(zapisz(-25000))).toMatch(/ujemn/)
    const po = await payload.findGlobal({ slug: 'ustawienia-sklepu', overrideAccess: true })
    expect(po.darmowaDostawaOdGroszy).toBe(przed.darmowaDostawaOdGroszy)
  })
})
