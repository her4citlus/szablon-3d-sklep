// @vitest-environment node
/**
 * Stan magazynowy: sklep go nie prowadzi (druk na zamówienie), więc pole `inventory` wtyczki jest
 * ukryte w panelu produktu i wariantu, a liczba zapisana w bazie nie blokuje sprzedaży.
 */
import type { Field, Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { walidacjaProduktu } from '@/plugins/walidacjaProduktu'

import {
  daneZamowienia,
  koszykGoscia,
  payloadTestowy,
  wariantWazonu24,
  zloz,
} from '../helpers/zamowienia'

let payload: Payload

/** Pole `inventory` gdziekolwiek w drzewie pól (zakładki, wiersze, grupy). */
function poleMagazynu(pola: Field[]): Field | undefined {
  for (const pole of pola) {
    if ('name' in pole && pole.name === 'inventory') return pole
    const zagniezdzone = [
      ...('fields' in pole && Array.isArray(pole.fields) ? [pole.fields] : []),
      ...('tabs' in pole ? pole.tabs.map((zakladka) => zakladka.fields) : []),
    ]
    for (const podpola of zagniezdzone) {
      const znalezione = poleMagazynu(podpola)
      if (znalezione) return znalezione
    }
  }
  return undefined
}

beforeAll(async () => {
  payload = await payloadTestowy()
})

describe('pole stanu magazynowego w panelu', () => {
  it.each(['products', 'variants'] as const)(
    '%s: pole ukryte, bez kolumny i filtra listy',
    (slug) => {
      const pole = poleMagazynu(payload.collections[slug].config.fields)
      expect(pole, `brak pola inventory w ${slug}`).toBeDefined()
      expect(pole?.admin).toMatchObject({
        hidden: true,
        disableListColumn: true,
        disableListFilter: true,
      })
    },
  )
})

describe('stan magazynowy nie blokuje sprzedaży', () => {
  let wazon: { produkt: number; wariant: number }
  let stanPrzed: number | null | undefined

  beforeAll(async () => {
    wazon = await wariantWazonu24(payload)
    const wariant = await payload.findByID({
      collection: 'variants',
      id: wazon.wariant,
      depth: 0,
      overrideAccess: true,
    })
    stanPrzed = wariant.inventory
    // Liczba wpisana kiedyś w panelu (zanim pole zostało ukryte) albo przez API.
    await payload.update({
      collection: 'variants',
      id: wazon.wariant,
      data: { inventory: 0 },
      overrideAccess: true,
    })
  })

  afterAll(async () => {
    await payload.update({
      collection: 'variants',
      id: wazon.wariant,
      data: { inventory: stanPrzed ?? null },
      overrideAccess: true,
    })
  })

  it('walidacja wtyczki przepuszcza pozycję ze stanem 0', () => {
    expect(() =>
      walidacjaProduktu({
        currency: 'PLN',
        product: { id: 1, priceInPLN: 1000, inventory: 0 },
        variant: { id: 2, priceInPLN: 1000, inventory: 0 },
        quantity: 3,
      } as unknown as Parameters<typeof walidacjaProduktu>[0]),
    ).not.toThrow()
  })

  it('zamówienie wariantu ze stanem 0 powstaje, a stan zostaje bez zmian', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload, 2)
    const wynik = await zloz(payload, daneZamowienia({ id: koszyk.id, sekret }))
    expect(['instrukcja', 'przekierowanie']).toContain(wynik.tresc.rodzaj)
    const wariant = await payload.findByID({
      collection: 'variants',
      id: wazon.wariant,
      depth: 0,
      overrideAccess: true,
    })
    expect(wariant.inventory).toBe(0)
  })
})
