// @vitest-environment node
/**
 * Puste szkice: przy autozapisie bez sprawdzania szkiców Payload tworzy dokument już przy wejściu
 * w „Stwórz nowy” (`@payloadcms/next/dist/views/Document/index.js`: tworzy, gdy autozapis włączony
 * i `!drafts.validate`), więc porzucony formularz produktu albo szuflada wariantu zostawiały pusty
 * szkic. Ze sprawdzaniem szkiców dokument powstaje dopiero przy pierwszym zapisie, a szkic bez
 * nazwy (produkt) albo bez produktu i opcji (wariant) się nie zapisze. Autozapis zostaje: działa
 * dla zapisanych już dokumentów (kolumna `autosave` w tabelach wersji bez zmian).
 */
import type { CollectionConfig, Payload } from 'payload'
import { hasAutosaveEnabled, hasDraftValidationEnabled, hasDraftsEnabled } from 'payload/shared'
import { beforeAll, describe, expect, it } from 'vitest'

import { payloadTestowy } from '../../helpers/zamowienia'

let payload: Payload

beforeAll(async () => {
  payload = await payloadTestowy()
})

const kolekcja = (slug: string): CollectionConfig =>
  payload.config.collections.find((k) => k.slug === slug) as CollectionConfig

describe('szkice produktów i wariantów', () => {
  it.each(['products', 'variants'])('%s: szkice z autozapisem i sprawdzaniem', (slug) => {
    expect(hasDraftsEnabled(kolekcja(slug))).toBe(true)
    expect(hasAutosaveEnabled(kolekcja(slug))).toBe(true)
    expect(hasDraftValidationEnabled(kolekcja(slug))).toBe(true)
  })

  it('żadna kolekcja z autozapisem nie tworzy dokumentu przy samym otwarciu formularza', () => {
    const tworzaceNaWejsciu = payload.config.collections
      .filter((k) => hasAutosaveEnabled(k) && !hasDraftValidationEnabled(k))
      .map((k) => k.slug)
    expect(tworzaceNaWejsciu).toEqual([])
  })

  it.each(['products', 'variants'] as const)('pusty szkic (%s) się nie zapisze', async (slug) => {
    // Szkic też jest wierszem tabeli głównej, więc zwykłe liczenie go obejmuje.
    const przed = await payload.count({ collection: slug, overrideAccess: true })
    await expect(
      payload.create({
        collection: slug,
        data: { _status: 'draft' } as never,
        draft: true,
        overrideAccess: true,
      }),
    ).rejects.toThrow()
    const po = await payload.count({ collection: slug, overrideAccess: true })
    expect(po.totalDocs).toBe(przed.totalDocs)
  })
})
