// @vitest-environment node
/**
 * Własny napis na wydruku — czyste funkcje (bez bazy): ustawienia z produktu, sprawdzanie napisu,
 * cena z dopłatą, porównanie pozycji koszyka, eksport CSV i kolejka druku.
 */
import { describe, expect, it } from 'vitest'

import { dopasujPozycjeKoszyka } from '@/collections/KoszykiNapis'
import {
  DOMYSLNA_ETYKIETA_NAPISU,
  DOMYSLNY_LIMIT_NAPISU,
  MAKS_LIMIT_NAPISU,
  cenaZNapisem,
  opisNapisu,
  sprawdzNapis,
  ustawieniaNapisu,
  type UstawieniaNapisu,
} from '@/lib/sklep/napis'
import { NAGLOWKI_CSV, wierszZamowienia } from '@/panel/eksport/csv'
import { zbudujKolejke } from '@/panel/pulpit/dane'
import type { Order } from '@/payload-types'

const brelok: UstawieniaNapisu = {
  etykieta: 'Imię na breloku',
  limit: 10,
  doplataGrosze: 500,
  wymagany: false,
}

describe('ustawieniaNapisu — pole „Własny napis” produktu', () => {
  it('wyłączony albo brak grupy = brak opcji', () => {
    expect(ustawieniaNapisu(undefined)).toBeNull()
    expect(ustawieniaNapisu(null)).toBeNull()
    expect(ustawieniaNapisu({ wlaczony: false, limitZnakow: 5 })).toBeNull()
  })

  it('puste pola dostają wartości domyślne, limit jest przycinany do 1–40', () => {
    expect(ustawieniaNapisu({ wlaczony: true })).toEqual({
      etykieta: DOMYSLNA_ETYKIETA_NAPISU,
      limit: DOMYSLNY_LIMIT_NAPISU,
      doplataGrosze: 0,
      wymagany: false,
    })
    expect(ustawieniaNapisu({ wlaczony: true, limitZnakow: 500 })?.limit).toBe(MAKS_LIMIT_NAPISU)
    expect(ustawieniaNapisu({ wlaczony: true, limitZnakow: 0 })?.limit).toBe(1)
    expect(ustawieniaNapisu({ wlaczony: true, doplataGrosze: -100 })?.doplataGrosze).toBe(0)
    expect(ustawieniaNapisu({ wlaczony: true, etykieta: '  Imię  ' })?.etykieta).toBe('Imię')
  })
})

describe('sprawdzNapis', () => {
  it('przycina białe znaki i normalizuje zapis (NFC)', () => {
    expect(sprawdzNapis('  ALA ', brelok)).toEqual({ ok: true, napis: 'ALA' })
    // „ą” zapisane jako „a” + ogonek liczy się jako jeden znak.
    expect(sprawdzNapis('Zosia ą̨'.normalize('NFD'), brelok)).toEqual({
      ok: true,
      napis: 'Zosia ą̨'.normalize('NFC'),
    })
  })

  it('pusty napis to brak napisu, chyba że jest wymagany', () => {
    expect(sprawdzNapis('', brelok)).toEqual({ ok: true, napis: null })
    expect(sprawdzNapis('   ', brelok)).toEqual({ ok: true, napis: null })
    expect(sprawdzNapis(undefined, brelok)).toEqual({ ok: true, napis: null })
    const wymagany = sprawdzNapis('', { ...brelok, wymagany: true })
    expect(wymagany.ok).toBe(false)
  })

  it('odrzuca za długi napis, licząc znaki, a nie jednostki UTF-16', () => {
    expect(sprawdzNapis('ABCDEFGHIJ', brelok).ok).toBe(true)
    const zaDlugi = sprawdzNapis('ABCDEFGHIJK', brelok)
    expect(zaDlugi).toEqual({ ok: false, blad: 'Napis może mieć najwyżej 10 znaków.' })
    expect(sprawdzNapis('😀'.repeat(10), brelok).ok).toBe(true)
  })

  it('odrzuca końce wiersza, tabulatory, znaki sterujące i niewidoczne', () => {
    for (const zly of ['A\nB', 'A\r\nB', 'A\tB', 'A\u0000B', 'A B', 'A‮B', 'A​B']) {
      expect(sprawdzNapis(zly, brelok).ok, JSON.stringify(zly)).toBe(false)
    }
  })

  it('odrzuca napis dla produktu bez tej opcji i wartość, która nie jest tekstem', () => {
    expect(sprawdzNapis('ALA', null).ok).toBe(false)
    expect(sprawdzNapis(null, null)).toEqual({ ok: true, napis: null })
    expect(sprawdzNapis(123, brelok).ok).toBe(false)
  })
})

describe('cenaZNapisem i opisNapisu', () => {
  it('dopłata tylko wtedy, gdy napis jest wpisany', () => {
    expect(cenaZNapisem(1500, brelok, 'ALA')).toBe(2000)
    expect(cenaZNapisem(1500, brelok, null)).toBe(1500)
    expect(cenaZNapisem(1500, null, 'ALA')).toBe(1500)
  })

  it('opis do list pozycji', () => {
    expect(opisNapisu('ALA')).toBe('napis „ALA”')
    expect(opisNapisu(null)).toBeNull()
    expect(opisNapisu('')).toBeNull()
  })
})

describe('dopasujPozycjeKoszyka — ten sam produkt z innym napisem to osobna pozycja', () => {
  const istniejaca = { product: 7, variant: 70, quantity: 1, napis: 'ALA' }

  it('ten sam napis (po przycięciu) łączy pozycje', () => {
    expect(
      dopasujPozycjeKoszyka({
        existingItem: istniejaca,
        newItem: { product: 7, variant: 70, napis: ' ALA ' },
      }),
    ).toBe(true)
  })

  it('inny napis albo brak napisu to osobna pozycja', () => {
    expect(
      dopasujPozycjeKoszyka({
        existingItem: istniejaca,
        newItem: { product: 7, variant: 70, napis: 'OLA' },
      }),
    ).toBe(false)
    expect(
      dopasujPozycjeKoszyka({ existingItem: istniejaca, newItem: { product: 7, variant: 70 } }),
    ).toBe(false)
    expect(
      dopasujPozycjeKoszyka({
        existingItem: { product: 7, variant: 70, quantity: 1, napis: null },
        newItem: { product: 7, variant: 70, napis: '' },
      }),
    ).toBe(true)
  })
})

const zamowienie = (zmiany: Partial<Order>): Order =>
  ({
    id: 1,
    numer: 'W-2026-0001',
    status: 'oplacone',
    createdAt: '2026-12-12T10:00:00.000Z',
    updatedAt: '2026-12-12T10:00:00.000Z',
    items: [],
    ...zmiany,
  }) as Order

describe('napis w eksporcie CSV i w kolejce druku', () => {
  it('CSV ma osobną kolumnę z napisami, zabezpieczoną przed formułami', () => {
    const indeks = NAGLOWKI_CSV.indexOf('Napisy na wydrukach' as (typeof NAGLOWKI_CSV)[number])
    expect(indeks).toBeGreaterThan(-1)
    const wiersz = wierszZamowienia(
      zamowienie({
        items: [
          { product: 1, quantity: 1, nazwa: 'Brelok', napis: 'ALA' },
          { product: 1, quantity: 2, nazwa: 'Wazon' },
        ] as Order['items'],
      }),
    )
    const komorki = wiersz.split(';')
    expect(komorki).toHaveLength(NAGLOWKI_CSV.length)
    expect(komorki[indeks]).toBe('"1 × Brelok: ALA"')

    const formula = wierszZamowienia(
      zamowienie({
        items: [{ product: 1, quantity: 1, nazwa: 'Brelok', napis: '=1+1' }] as Order['items'],
      }),
    )
    expect(formula.split(';')[indeks]).toBe('"1 × Brelok: =1+1"')
    expect(formula).not.toMatch(/;"=/)
  })

  it('pozycje z napisem są osobnymi wierszami kolejki, z napisem i numerem zamówienia', () => {
    const kolejka = zbudujKolejke([
      zamowienie({
        id: 1,
        numer: 'W-2026-0001',
        items: [
          { id: 'a', product: 5, quantity: 1, nazwa: 'Brelok', kolor: 'Grafit', napis: 'ALA' },
          { id: 'b', product: 5, quantity: 1, nazwa: 'Brelok', kolor: 'Grafit', napis: 'OLA' },
          { id: 'c', product: 5, quantity: 2, nazwa: 'Brelok', kolor: 'Grafit' },
        ] as Order['items'],
      }),
      zamowienie({
        id: 2,
        numer: 'W-2026-0002',
        items: [
          { id: 'd', product: 5, quantity: 1, nazwa: 'Brelok', kolor: 'Grafit', napis: 'ALA' },
        ] as Order['items'],
      }),
    ])
    expect(kolejka).toHaveLength(4)
    const zNapisem = kolejka.filter((p) => p.napis)
    expect(zNapisem.map((p) => [p.napis, p.numerZamowienia])).toEqual(
      expect.arrayContaining([
        ['ALA', 'W-2026-0001'],
        ['OLA', 'W-2026-0001'],
        ['ALA', 'W-2026-0002'],
      ]),
    )
    expect(kolejka.find((p) => !p.napis)).toMatchObject({ doDruku: 2, napis: null })
  })
})
