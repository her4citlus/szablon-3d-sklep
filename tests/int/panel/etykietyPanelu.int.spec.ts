// @vitest-environment node
/**
 * Panel oczami sprzedawcy: bez zakładki „API”, bez grupy „Techniczne” w menu, polskie etykiety pól
 * wtyczki sklepu (zamiast „Title”, „Variant options”, „Cart”) i klucz opcji wypełniany z nazwy.
 */
import type { CollectionConfig, Field, Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { payloadTestowy } from '../../helpers/zamowienia'

let payload: Payload
const doUsuniecia: number[] = []

beforeAll(async () => {
  payload = await payloadTestowy()
})

afterAll(async () => {
  for (const id of doUsuniecia) {
    await payload.delete({ collection: 'variantOptions', id, overrideAccess: true })
  }
})

const kolekcja = (slug: string): CollectionConfig =>
  payload.config.collections.find((k) => k.slug === slug) as CollectionConfig

function pole(
  slug: string,
  nazwa: string,
): Field & { label?: unknown; admin?: { description?: unknown } } {
  const znalezione = kolekcja(slug).fields.find((p) => 'name' in p && p.name === nazwa)
  expect(znalezione, `${slug}.${nazwa}`).toBeDefined()
  return znalezione as Field & { label?: unknown; admin?: { description?: unknown } }
}

describe('menu i ekrany dokumentów', () => {
  it('żadna kolekcja ani global nie pokazuje zakładki „API”', () => {
    // Wewnętrzne kolekcje Payload (`payload-*`) dochodzą po wtyczkach i nie mają ekranów w panelu.
    const sklepu = payload.config.collections.filter((k) => !k.slug.startsWith('payload-'))
    expect(sklepu.length).toBeGreaterThan(5)
    for (const k of sklepu) expect(k.admin?.hideAPIURL, k.slug).toBe(true)
    for (const g of payload.config.globals) expect(g.admin?.hideAPIURL, g.slug).toBe(true)
  })

  it('grupy „Techniczne” nie ma; transakcje i adresy są poza menu, typy wariantów w Katalogu', () => {
    const grupy = payload.config.collections.map((k) => k.admin?.group)
    expect(grupy).not.toContain('Techniczne')
    expect(kolekcja('transactions').admin?.group).toBe(false)
    expect(kolekcja('addresses').admin?.group).toBe(false)
    expect(kolekcja('variantTypes').admin?.group).toBe('Katalog')
    expect(kolekcja('variantOptions').admin?.group).toBe('Katalog')
  })
})

describe('polskie etykiety pól wtyczki sklepu', () => {
  it('wariant: nazwa, produkt, kolor i rozmiar', () => {
    expect(pole('variants', 'title').label).toBe('Nazwa wariantu')
    expect(String(pole('variants', 'title').admin?.description)).not.toMatch(/administrative/)
    expect(pole('variants', 'product').label).toBe('Produkt')
    expect(pole('variants', 'options').label).toBe('Kolor i rozmiar')
  })

  it('typ wariantu i opcja: bez „Label/Name/Options” i bez angielskiego opisu', () => {
    expect(pole('variantTypes', 'label').label).toBe('Nazwa')
    expect(pole('variantTypes', 'name').label).toBe('Klucz')
    expect(pole('variantTypes', 'options').label).toBe('Opcje tego typu')
    expect(pole('variantOptions', 'value').label).toBe('Klucz w adresie')
    expect(String(pole('variantOptions', 'value').admin?.description)).not.toMatch(/should be/)
  })

  it('transakcja: koszyk po polsku; galeria produktu: „Zdjęcie” zamiast „Gallery”', () => {
    expect(pole('transactions', 'cart').label).toBe('Koszyk')
    const zakladki = kolekcja('products').fields.find((p) => p.type === 'tabs')
    const galeria = (zakladki && 'tabs' in zakladki ? zakladki.tabs : [])
      .flatMap((z) => z.fields)
      .find((p) => 'name' in p && p.name === 'gallery')
    expect(galeria && 'labels' in galeria ? galeria.labels : undefined).toEqual({
      singular: 'Zdjęcie',
      plural: 'Zdjęcia',
    })
  })
})

describe('klucz opcji wariantu', () => {
  it('pusty klucz wypełnia się z nazwy, bez polskich liter', async () => {
    const { docs } = await payload.find({
      collection: 'variantTypes',
      where: { name: { equals: 'kolor' } },
      limit: 1,
      overrideAccess: true,
    })
    const opcja = await payload.create({
      collection: 'variantOptions',
      data: { label: 'Złoty piasek', variantType: docs[0]!.id } as {
        label: string
        value: string
        variantType: number
      },
      overrideAccess: true,
    })
    doUsuniecia.push(opcja.id)
    expect(opcja.value).toBe('zloty-piasek')
  })

  it('podany klucz zostaje', async () => {
    const { docs } = await payload.find({
      collection: 'variantTypes',
      where: { name: { equals: 'kolor' } },
      limit: 1,
      overrideAccess: true,
    })
    const opcja = await payload.create({
      collection: 'variantOptions',
      data: { label: 'Złoty piasek 2', value: 'zloto', variantType: docs[0]!.id },
      overrideAccess: true,
    })
    doUsuniecia.push(opcja.id)
    expect(opcja.value).toBe('zloto')
  })
})
