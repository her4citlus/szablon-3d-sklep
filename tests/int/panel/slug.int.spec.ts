// @vitest-environment node
/**
 * Adres produktu i kategorii tworzony z nazwy: polskie litery zamienione na łacińskie
 * („Kubek Sędziego” → `kubek-sedziego`, nie `kubek-sdziego`).
 */
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { slugZNazwy, utworzSlug } from '@/lib/sklep/slug'
import { payloadTestowy } from '../../helpers/zamowienia'

describe('utworzSlug', () => {
  it('zamienia polskie litery na łacińskie', () => {
    expect(utworzSlug('Kubek Sędziego')).toBe('kubek-sedziego')
    expect(utworzSlug('ąćęłńóśźż')).toBe('acelnoszz')
    expect(utworzSlug('ĄĆĘŁŃÓŚŹŻ')).toBe('acelnoszz')
    expect(utworzSlug('Stojak na słuchawki Łuk')).toBe('stojak-na-sluchawki-luk')
  })

  it('usuwa inne znaki diakrytyczne i znaki spoza adresu', () => {
    expect(utworzSlug('Café Crème')).toBe('cafe-creme')
    expect(utworzSlug('Podkładki Ul, 4 szt.')).toBe('podkladki-ul-4-szt')
    expect(utworzSlug('Wazon „Spirala” 🌀 (duży)')).toBe('wazon-spirala-duzy')
  })

  it('jeden łącznik zamiast spacji, podkreśleń i powtórzeń; bez łączników na końcach', () => {
    expect(utworzSlug('  Na   biurko  ')).toBe('na-biurko')
    expect(utworzSlug('do_domu -- i - ogrodu')).toBe('do-domu-i-ogrodu')
    expect(utworzSlug('-brelok-')).toBe('brelok')
  })

  it('brak tekstu albo sam znak spoza adresu: brak sluga', () => {
    expect(utworzSlug(undefined)).toBeUndefined()
    expect(utworzSlug(null)).toBeUndefined()
    expect(utworzSlug(42)).toBeUndefined()
    expect(utworzSlug('   ')).toBeUndefined()
    expect(utworzSlug('🌀')).toBeUndefined()
  })

  it('gotowy slug zostaje bez zmian', () => {
    expect(utworzSlug('kubek-sdziego')).toBe('kubek-sdziego')
    expect(utworzSlug('organizer-plaster')).toBe('organizer-plaster')
  })
})

describe('slug w bazie (kategorie i produkty)', () => {
  let payload: Payload
  const doUsuniecia: number[] = []

  beforeAll(async () => {
    payload = await payloadTestowy()
  })

  afterAll(async () => {
    for (const id of doUsuniecia) {
      await payload.delete({ collection: 'categories', id, overrideAccess: true })
    }
  })

  it('nowa kategoria dostaje slug z polskimi literami zamienionymi na łacińskie', async () => {
    const kategoria = await payload.create({
      collection: 'categories',
      // Bez `slug`: tworzy go hook pola (typy wymagają pola, więc rzutowanie).
      data: { title: 'Ozdoby świąteczne Żółte' } as { title: string; slug: string },
      overrideAccess: true,
    })
    doUsuniecia.push(kategoria.id)
    expect(kategoria.slug).toBe('ozdoby-swiateczne-zolte')

    // Zmiana nazwy nie zmienia już adresu (linki w wyszukiwarkach zostają ważne).
    const poZmianie = await payload.update({
      collection: 'categories',
      id: kategoria.id,
      data: { title: 'Ozdoby na choinkę' },
      overrideAccess: true,
    })
    expect(poZmianie.slug).toBe('ozdoby-swiateczne-zolte')
  })

  it('istniejący produkt zachowuje dotychczasowy slug po zapisie', async () => {
    const { docs } = await payload.find({
      collection: 'products',
      where: { slug: { equals: 'stojak-sluchawki' } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    const produkt = docs[0]
    expect(produkt).toBeDefined()
    const poZapisie = await payload.update({
      collection: 'products',
      id: produkt!.id,
      data: { title: produkt!.title },
      overrideAccess: true,
    })
    expect(poZapisie.slug).toBe('stojak-sluchawki')
  })
})

describe('slugZNazwy (funkcja dla pola slug w Payload)', () => {
  it('bierze wartość do zamiany z argumentu Payload', () => {
    expect(slugZNazwy({ data: {}, req: {} as never, valueToSlugify: 'Pudełko Gwint' })).toBe(
      'pudelko-gwint',
    )
  })
})
