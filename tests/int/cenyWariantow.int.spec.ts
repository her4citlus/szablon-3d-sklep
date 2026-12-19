// @vitest-environment node
/**
 * Cena wariantu = cena bazowa produktu + dopłaty jego opcji (w groszach), po każdej zmianie:
 * - dopłaty rozmiaru (wcześniej warianty zostawały ze starą ceną),
 * - ceny bazowej opublikowanego produktu,
 * - ceny w szkicu, który potem zostaje opublikowany (wcześniej przy publikacji poprzedni stan był
 *   już szkicem z nową ceną, więc hook uznawał, że cena się nie zmieniła),
 * - ceny produktu, który nigdy nie był opublikowany (szkic — klient i tak go nie widzi).
 * Szkic opublikowanego produktu nie zmienia ceny, którą płaci klient, aż do publikacji.
 */
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { payloadTestowy } from '../helpers/zamowienia'

let payload: Payload
const sprzatanie: { collection: 'products' | 'variants' | 'variantOptions'; id: number }[] = []

let typKoloru: number
let typRozmiaru: number
let kolor: number
let maly: number
let duzy: number

const dodaj = <T extends { id: number }>(
  collection: 'products' | 'variants' | 'variantOptions',
  doc: T,
): T => {
  sprzatanie.unshift({ collection, id: doc.id })
  return doc
}

async function typ(nazwa: string): Promise<number> {
  const { docs } = await payload.find({
    collection: 'variantTypes',
    where: { name: { equals: nazwa } },
    limit: 1,
    overrideAccess: true,
  })
  return docs[0]!.id
}

async function opcja(label: string, variantType: number, doplataGrosze = 0): Promise<number> {
  const doc = await payload.create({
    collection: 'variantOptions',
    data: { label, value: `test-cen-${label}`, variantType, doplataGrosze },
    overrideAccess: true,
  })
  return dodaj('variantOptions', doc).id
}

async function produkt(tytul: string, cenaGrosze: number, status: 'draft' | 'published') {
  const data = {
    title: tytul,
    priceInPLNEnabled: true,
    priceInPLN: cenaGrosze,
    enableVariants: true,
    variantTypes: [typKoloru, typRozmiaru],
    _status: status,
  }
  const doc =
    status === 'draft'
      ? await payload.create({ collection: 'products', data, draft: true, overrideAccess: true })
      : // Adres (slug) wypełnia hook z nazwy, a typ danych wymaga go wprost.
        await payload.create({ collection: 'products', data: data as never, overrideAccess: true })
  dodaj('products', doc)
  const warianty: number[] = []
  for (const rozmiar of [maly, duzy]) {
    const wariant = await payload.create({
      collection: 'variants',
      data: { product: doc.id, options: [kolor, rozmiar], inventory: null, _status: 'published' },
      overrideAccess: true,
    })
    warianty.push(dodaj('variants', wariant).id)
  }
  return { id: doc.id, warianty }
}

/** Cena wariantu zapisana w tabeli głównej — ta, którą płaci klient. */
async function cena(wariant: number): Promise<number | null | undefined> {
  const doc = await payload.findByID({
    collection: 'variants',
    id: wariant,
    depth: 0,
    overrideAccess: true,
  })
  return doc.priceInPLN
}

beforeAll(async () => {
  payload = await payloadTestowy()
  typKoloru = await typ('kolor')
  typRozmiaru = await typ('rozmiar')
  kolor = await opcja('kolor', typKoloru)
  maly = await opcja('maly', typRozmiaru, 0)
  duzy = await opcja('duzy', typRozmiaru, 1000)
})

afterAll(async () => {
  for (const { collection, id } of sprzatanie) {
    await payload.delete({ collection, id, overrideAccess: true }).catch(() => undefined)
  }
})

describe('cena wariantu = cena bazowa + dopłata', () => {
  it('nowy wariant dostaje cenę bazową z dopłatą', async () => {
    const p = await produkt('Test cen A', 5000, 'published')
    expect(await cena(p.warianty[0]!)).toBe(5000)
    expect(await cena(p.warianty[1]!)).toBe(6000)
  })

  it('zmiana samej dopłaty rozmiaru przelicza warianty z tym rozmiarem', async () => {
    const p = await produkt('Test cen B', 5000, 'published')
    await payload.update({
      collection: 'variantOptions',
      id: duzy,
      data: { doplataGrosze: 2500 },
      overrideAccess: true,
    })
    expect(await cena(p.warianty[0]!)).toBe(5000)
    expect(await cena(p.warianty[1]!)).toBe(7500)
    // Przeliczenie nie ukrywa opublikowanego wariantu.
    const wariant = await payload.findByID({
      collection: 'variants',
      id: p.warianty[1]!,
      overrideAccess: true,
    })
    expect(wariant._status).toBe('published')
    await payload.update({
      collection: 'variantOptions',
      id: duzy,
      data: { doplataGrosze: 1000 },
      overrideAccess: true,
    })
    expect(await cena(p.warianty[1]!)).toBe(6000)
  })

  it('zmiana ceny opublikowanego produktu przelicza warianty', async () => {
    const p = await produkt('Test cen C', 5000, 'published')
    await payload.update({
      collection: 'products',
      id: p.id,
      data: { priceInPLN: 4000, _status: 'published' },
      overrideAccess: true,
    })
    expect(await cena(p.warianty[0]!)).toBe(4000)
    expect(await cena(p.warianty[1]!)).toBe(5000)
  })

  it('szkic opublikowanego produktu nie zmienia ceny dla klienta, publikacja już tak', async () => {
    const p = await produkt('Test cen D', 5000, 'published')
    await payload.update({
      collection: 'products',
      id: p.id,
      data: { priceInPLN: 7000 },
      draft: true,
      overrideAccess: true,
    })
    expect(await cena(p.warianty[1]!)).toBe(6000)

    await payload.update({
      collection: 'products',
      id: p.id,
      data: { _status: 'published' },
      overrideAccess: true,
    })
    expect(await cena(p.warianty[0]!)).toBe(7000)
    expect(await cena(p.warianty[1]!)).toBe(8000)
  })

  it('produkt nigdy nieopublikowany: zmiana ceny w szkicu przelicza warianty', async () => {
    const p = await produkt('Test cen E', 5000, 'draft')
    expect(await cena(p.warianty[1]!)).toBe(6000)
    await payload.update({
      collection: 'products',
      id: p.id,
      data: { priceInPLN: 3000 },
      draft: true,
      overrideAccess: true,
    })
    expect(await cena(p.warianty[0]!)).toBe(3000)
    expect(await cena(p.warianty[1]!)).toBe(4000)
  })
})
