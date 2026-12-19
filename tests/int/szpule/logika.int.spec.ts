// @vitest-environment node
/**
 * Stan szpul filamentu — logika bez bazy: odejmowanie (bez ujemnych stanów), gramy na kolor,
 * automatyczny znacznik „chwilowo brak” i jego zdejmowanie, zestawienie na pulpit.
 */
import { describe, expect, it } from 'vitest'

import {
  PROG_DOMYSLNY_G,
  gramyNaKolory,
  odejmij,
  zestawienieSzpul,
  znacznikBraku,
  type StanSzpuli,
} from '@/lib/szpule/logika'

const stan = (zmiany: Partial<StanSzpuli> = {}): StanSzpuli => ({
  zostaloG: 500,
  ostrzegajPonizejG: null,
  samOznaczBrak: true,
  chwilowoBrak: false,
  brakAutomatyczny: false,
  ...zmiany,
})

describe('odejmij', () => {
  it('odejmuje gramy i nie schodzi poniżej zera', () => {
    expect(odejmij(500, 95)).toBe(405)
    expect(odejmij(50, 95)).toBe(0)
    expect(odejmij(0, 10)).toBe(0)
  })

  it('ujemne albo niepoprawne gramy nie zmieniają stanu', () => {
    expect(odejmij(100, -20)).toBe(100)
    expect(odejmij(100, Number.NaN)).toBe(100)
  })
})

describe('gramyNaKolory', () => {
  const wagi = new Map([
    [1, 95],
    [2, 6],
  ])
  const kolorWariantu = new Map([
    [10, 100],
    [11, 100],
    [12, 101],
  ])

  it('waga produktu × sztuki, zsumowana na kolor', () => {
    const wynik = gramyNaKolory(
      [
        { product: 1, variant: 10, quantity: 2 },
        { product: 2, variant: 11, quantity: 3 },
        { product: 1, variant: 12, quantity: 1 },
      ],
      wagi,
      kolorWariantu,
    )
    expect(wynik.get(100)).toBe(95 * 2 + 6 * 3)
    expect(wynik.get(101)).toBe(95)
  })

  it('pomija pozycje bez wagi, bez wariantu i bez koloru', () => {
    const wynik = gramyNaKolory(
      [
        { product: 3, variant: 10, quantity: 1 },
        { product: 1, variant: null, quantity: 1 },
        { product: 1, variant: 99, quantity: 1 },
        { product: { id: 1 }, variant: { id: 10 }, quantity: 1 },
      ],
      wagi,
      kolorWariantu,
    )
    expect([...wynik.entries()]).toEqual([[100, 95]])
  })
})

describe('znacznikBraku', () => {
  it('puste pole stanu: nic się nie zmienia (także ręczny znacznik)', () => {
    expect(znacznikBraku(stan({ zostaloG: null }), 95, false)).toEqual({
      chwilowoBrak: false,
      brakAutomatyczny: false,
    })
    expect(znacznikBraku(stan({ zostaloG: null, chwilowoBrak: true }), 95, false)).toEqual({
      chwilowoBrak: true,
      brakAutomatyczny: false,
    })
  })

  it('stan zero z włączonym przełącznikiem: automatyczny „chwilowo brak”', () => {
    expect(znacznikBraku(stan({ zostaloG: 0 }), null, false)).toEqual({
      chwilowoBrak: true,
      brakAutomatyczny: true,
    })
  })

  it('stan mniejszy niż najmniejsza rzecz w tym kolorze: też brak', () => {
    expect(znacznikBraku(stan({ zostaloG: 40 }), 95, false).chwilowoBrak).toBe(true)
    expect(znacznikBraku(stan({ zostaloG: 95 }), 95, false).chwilowoBrak).toBe(false)
  })

  it('wyłączony przełącznik: bez automatycznego znacznika', () => {
    expect(znacznikBraku(stan({ zostaloG: 0, samOznaczBrak: false }), null, false)).toEqual({
      chwilowoBrak: false,
      brakAutomatyczny: false,
    })
  })

  it('uzupełnienie powyżej progu zdejmuje znacznik ustawiony automatycznie', () => {
    const auto = { chwilowoBrak: true, brakAutomatyczny: true }
    expect(znacznikBraku(stan({ ...auto, zostaloG: 1000 }), 95, false)).toEqual({
      chwilowoBrak: false,
      brakAutomatyczny: false,
    })
    // Poniżej progu ostrzegania (domyślnie 200 g) znacznik zostaje.
    expect(znacznikBraku(stan({ ...auto, zostaloG: PROG_DOMYSLNY_G - 1 }), 95, false)).toEqual(auto)
    // Własny próg sprzedawcy.
    expect(
      znacznikBraku(stan({ ...auto, zostaloG: 150, ostrzegajPonizejG: 100 }), 95, false),
    ).toEqual({ chwilowoBrak: false, brakAutomatyczny: false })
  })

  it('ręcznego znacznika sprzedawcy uzupełnienie nie zdejmuje', () => {
    expect(znacznikBraku(stan({ zostaloG: 1000, chwilowoBrak: true }), 95, false)).toEqual({
      chwilowoBrak: true,
      brakAutomatyczny: false,
    })
  })

  it('ręczna zmiana znacznika przez sprzedawcę kasuje „automatycznie”', () => {
    expect(
      znacznikBraku(stan({ zostaloG: 0, chwilowoBrak: false, brakAutomatyczny: true }), null, true),
    ).toEqual({ chwilowoBrak: false, brakAutomatyczny: false })
    expect(znacznikBraku(stan({ zostaloG: 1000, chwilowoBrak: true }), null, true)).toEqual({
      chwilowoBrak: true,
      brakAutomatyczny: false,
    })
  })
})

describe('zestawienieSzpul', () => {
  const opcja = (id: number, nazwa: string, zostaloG: number | null, zmiany = {}) => ({
    id,
    nazwa,
    zostaloG,
    ostrzegajPonizejG: null,
    chwilowoBrak: false,
    ...zmiany,
  })

  it('pokazuje kolory poniżej progu, brakujące i te, na które jest zapotrzebowanie', () => {
    const wiersze = zestawienieSzpul(
      [
        opcja(1, 'Grafit', 0),
        opcja(2, 'Kreda', 150),
        opcja(3, 'Szałwia', 900),
        opcja(4, 'Musztarda', 900),
        opcja(5, 'Bez liczenia', null),
      ],
      [
        { kolor: 'Szałwia', gramy: 1200 },
        { kolor: 'Musztarda', gramy: 300 },
      ],
    )
    expect(wiersze.map((w) => [w.nazwa, w.stan, w.potrzebaG, w.wystarczy])).toEqual([
      ['Grafit', 'brak', 0, true],
      ['Szałwia', 'nie-wystarczy', 1200, false],
      ['Kreda', 'konczy-sie', 0, true],
      ['Musztarda', 'ok', 300, true],
    ])
  })

  it('bez śledzonych kolorów: pusta lista', () => {
    expect(zestawienieSzpul([opcja(1, 'Grafit', null)], [{ kolor: 'Grafit', gramy: 10 }])).toEqual(
      [],
    )
  })
})
