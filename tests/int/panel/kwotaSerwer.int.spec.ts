// @vitest-environment node
/**
 * Obrona serwera pól kwoty (`src/panel/kwota/serwer.ts` + `walidujGrosze`): zapis przez API nie
 * przejdzie z tekstem zamiast liczby groszy (Payload zamieniłby „1 234,50” przez `parseFloat` na
 * 1 grosz), ze znacznikiem błędnej kwoty z pola panelu, z ceną ujemną, ułamkiem grosza ani ponad
 * limit. Poprawna liczba groszy zapisuje się bez zmian.
 */
import type { Block, Config, Field, Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  KOMUNIKAT_BLEDNEJ_KWOTY,
  MAKS_GROSZY,
  ZNACZNIK_BLEDNEJ_KWOTY,
  tekstZamiastKwoty,
  walidujGrosze,
} from '@/panel/kwota/kwota'
import {
  bledyKwotWDanych,
  kwotyTylkoLiczba,
  maPoleKwoty,
  odrzucKwotyTekstem,
} from '@/panel/kwota/serwer'

import { payloadTestowy } from '../../helpers/zamowienia'

describe('tekstZamiastKwoty — surowe dane zapisu', () => {
  it('liczba i brak wartości przechodzą (resztę sprawdza walidujGrosze)', () => {
    expect(tekstZamiastKwoty(4950)).toBeNull()
    expect(tekstZamiastKwoty(null)).toBeNull()
    expect(tekstZamiastKwoty(undefined)).toBeNull()
    expect(tekstZamiastKwoty('')).toBeNull()
  })

  it('tekst z liczbą jest odrzucany, zamiast zamiany przez parseFloat', () => {
    for (const tekst of ['4950', '1 234,50', '12,345', '1.234,50']) {
      expect(tekstZamiastKwoty(tekst), tekst).toEqual(expect.stringMatching(/tekstem/))
    }
  })

  it('znacznik błędnej kwoty z pola panelu ma własny komunikat', () => {
    expect(tekstZamiastKwoty(ZNACZNIK_BLEDNEJ_KWOTY)).toBe(KOMUNIKAT_BLEDNEJ_KWOTY)
    expect(walidujGrosze(ZNACZNIK_BLEDNEJ_KWOTY)).toBe(KOMUNIKAT_BLEDNEJ_KWOTY)
  })
})

describe('bledyKwotWDanych — ścieżki pól kwoty w danych', () => {
  const pola: Field[] = [
    { name: 'cena', type: 'number', validate: walidujGrosze },
    { name: 'inna', type: 'number' },
    { type: 'row', fields: [{ name: 'wRzedzie', type: 'number', validate: walidujGrosze }] },
    {
      name: 'grupa',
      type: 'group',
      fields: [{ name: 'doplata', type: 'number', validate: walidujGrosze }],
    },
    {
      name: 'lista',
      type: 'array',
      fields: [{ name: 'kwota', type: 'number', validate: walidujGrosze }],
    },
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Bez nazwy',
          fields: [{ name: 'wZakladce', type: 'number', validate: walidujGrosze }],
        },
        {
          name: 'nazwana',
          label: 'Nazwana',
          fields: [{ name: 'kwota', type: 'number', validate: walidujGrosze }],
        },
      ],
    },
  ]

  it('znajduje tekst w polach kwoty na każdym poziomie, pomija inne pola liczbowe', () => {
    const bledy = bledyKwotWDanych(pola, {
      cena: '12,345',
      inna: '7',
      wRzedzie: ZNACZNIK_BLEDNEJ_KWOTY,
      grupa: { doplata: '5' },
      lista: [{ kwota: 100 }, { kwota: '1 234,50' }],
      wZakladce: '1',
      nazwana: { kwota: '2' },
    })
    expect(bledy.map((b) => b.path).sort()).toEqual(
      ['cena', 'grupa.doplata', 'lista.1.kwota', 'nazwana.kwota', 'wRzedzie', 'wZakladce'].sort(),
    )
  })

  it('liczby i brak danych nie dają błędów', () => {
    expect(bledyKwotWDanych(pola, { cena: 4950, lista: [{ kwota: null }] })).toEqual([])
    expect(bledyKwotWDanych(pola, undefined)).toEqual([])
  })
})

describe('pola typu blocks (sztuczna konfiguracja)', () => {
  const blokCeny: Block = {
    slug: 'cena',
    fields: [
      { name: 'kwota', type: 'number', validate: walidujGrosze },
      { name: 'ilosc', type: 'number' },
    ],
  }
  const blokZagniezdzony: Block = {
    slug: 'pakiet',
    fields: [
      {
        name: 'pozycje',
        type: 'array',
        fields: [{ name: 'doplata', type: 'number', validate: walidujGrosze }],
      },
    ],
  }
  const blokTekstu: Block = { slug: 'tekst', fields: [{ name: 'tresc', type: 'text' }] }
  const pola: Field[] = [
    { name: 'uklad', type: 'blocks', blocks: [blokCeny, blokTekstu] },
    // Blok podany w `blockReferences` jako obiekt (nie sam slug) też jest sprawdzany.
    { name: 'inne', type: 'blocks', blocks: [], blockReferences: [blokZagniezdzony] },
  ]

  it('maPoleKwoty wchodzi w bloki (także w blockReferences), pole bez kwoty zostaje bez obrony', () => {
    expect(maPoleKwoty([pola[0]!])).toBe(true)
    expect(maPoleKwoty([pola[1]!])).toBe(true)
    expect(maPoleKwoty([{ name: 'uklad', type: 'blocks', blocks: [blokTekstu] }])).toBe(false)
    // Wtyczka podpina obronę do kolekcji, której jedyne pole kwoty siedzi w bloku.
    const config = kwotyTylkoLiczba({
      collections: [{ slug: 'strony', fields: [pola[0]!] }],
    } as unknown as Config) as Config
    expect(config.collections?.[0]?.hooks?.beforeOperation).toContain(odrzucKwotyTekstem)
  })

  it('bledyKwotWDanych znajduje tekst w polu kwoty bloku po blockType, ze ścieżką wiersza', () => {
    const bledy = bledyKwotWDanych(pola, {
      uklad: [
        { blockType: 'tekst', tresc: '12,50' },
        { blockType: 'cena', kwota: 100, ilosc: '3' },
        { blockType: 'cena', kwota: '1 234,50' },
      ],
      inne: [{ blockType: 'pakiet', pozycje: [{ doplata: 5 }, { doplata: '7' }] }],
    })
    expect(bledy.map((b) => b.path)).toEqual(['uklad.2.kwota', 'inne.0.pozycje.1.doplata'])
  })

  it('wiersz bez znanego blockType, liczby i brak danych nie dają błędów', () => {
    expect(
      bledyKwotWDanych(pola, {
        uklad: [
          { blockType: 'nieznany', kwota: '5' },
          { kwota: '5' },
          null,
          { blockType: 'cena', kwota: 4950 },
        ],
        inne: 'nie-tablica',
      }),
    ).toEqual([])
  })
})

describe('zapis ceny produktu i dopłaty przez API Payload', () => {
  let payload: Payload
  let idProduktu: number
  let idOpcji: number
  const CENA = 4321

  beforeAll(async () => {
    payload = await payloadTestowy()
    const produkt = await payload.create({
      collection: 'products',
      data: {
        title: 'Test obrony kwot',
        priceInPLNEnabled: true,
        priceInPLN: CENA,
        _status: 'published',
        // Adres (slug) wypełnia hook z nazwy, a typ danych wymaga go wprost.
      } as never,
      overrideAccess: true,
    })
    idProduktu = produkt.id
    const { docs } = await payload.find({
      collection: 'variantTypes',
      where: { name: { equals: 'rozmiar' } },
      limit: 1,
      overrideAccess: true,
    })
    const opcja = await payload.create({
      collection: 'variantOptions',
      data: {
        label: 'Test obrony kwot',
        value: 'test-obrony-kwot',
        variantType: docs[0]!.id,
        doplataGrosze: 500,
      },
      overrideAccess: true,
    })
    idOpcji = opcja.id
  })

  afterAll(async () => {
    if (idOpcji)
      await payload.delete({ collection: 'variantOptions', id: idOpcji, overrideAccess: true })
    if (idProduktu)
      await payload.delete({ collection: 'products', id: idProduktu, overrideAccess: true })
  })

  const cenaWBazie = async (): Promise<unknown> =>
    (await payload.findByID({ collection: 'products', id: idProduktu, overrideAccess: true }))
      .priceInPLN

  const zapiszCene = (priceInPLN: unknown) =>
    payload.update({
      collection: 'products',
      id: idProduktu,
      data: { priceInPLN } as never,
      overrideAccess: true,
    })

  it.each([
    ['tekst „1 234,50” (parseFloat dałby 1 grosz)', '1 234,50'],
    ['tekst „12,345” (parseFloat dałby 12 groszy)', '12,345'],
    ['znacznik błędnej kwoty z panelu', ZNACZNIK_BLEDNEJ_KWOTY],
    ['cena ujemna', -1],
    ['ułamek grosza', 49.5],
    ['ponad limit', MAKS_GROSZY + 1],
  ])('odrzuca: %s — cena bez zmian', async (_opis, wartosc) => {
    await expect(zapiszCene(wartosc)).rejects.toThrow(/Cena brutto|invalid|nieprawid/i)
    expect(await cenaWBazie()).toBe(CENA)
  })

  it('przyjmuje poprawną liczbę groszy', async () => {
    await zapiszCene(12345)
    expect(await cenaWBazie()).toBe(12345)
    await zapiszCene(CENA)
  })

  it('dopłata rozmiaru jako tekst jest odrzucana, dopłata bez zmian', async () => {
    await expect(
      payload.update({
        collection: 'variantOptions',
        id: idOpcji,
        data: { doplataGrosze: '30,00' } as never,
        overrideAccess: true,
      }),
    ).rejects.toThrow()
    const opcja = await payload.findByID({
      collection: 'variantOptions',
      id: idOpcji,
      overrideAccess: true,
    })
    expect(opcja.doplataGrosze).toBe(500)
  })
})
