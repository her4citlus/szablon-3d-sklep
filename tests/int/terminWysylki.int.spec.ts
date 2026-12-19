// @vitest-environment node
/**
 * Przewidywany termin wysyłki z kolejki druku (src/lib/sklep/terminWysylki.ts): dni robocze
 * pon–pt bez świąt ustawowych w Polsce, zaokrąglenie w górę, minimum = dolna granica „Czasu
 * realizacji”, dzień liczony w strefie Europe/Warsaw. Dzień złożenia zamówienia się nie liczy.
 */
import { describe, expect, it } from 'vitest'

import {
  czyDzienRoboczy,
  dzisWWarszawie,
  opisDnia,
  planWysylki,
  przewidywanaWysylka,
  swietaWPolsce,
  zdanieOTerminie,
} from '@/lib/sklep/terminWysylki'

/** Plan z dniem „dziś” podanym wprost (bez zegara), 5 rzeczy dziennie, od 3 dni. */
const plan = (dzis: string, sztukWKolejce = 0, dziennie = 5, odDni = 3) => ({
  dzis,
  sztukWKolejce,
  dziennie,
  odDni,
})

describe('swietaWPolsce', () => {
  it('ma stałe święta i święta liczone od Wielkanocy', () => {
    const swieta2026 = swietaWPolsce(2026)
    for (const dzien of [
      '2026-01-01',
      '2026-01-06',
      '2026-04-05', // Wielkanoc
      '2026-04-06', // Poniedziałek Wielkanocny
      '2026-05-01',
      '2026-05-03',
      '2026-05-24', // Zielone Świątki
      '2026-06-04', // Boże Ciało
      '2026-08-15',
      '2026-11-01',
      '2026-11-11',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
    ]) {
      expect(swieta2026.has(dzien), dzien).toBe(true)
    }
    expect(swieta2026.size).toBe(14)
    expect(swietaWPolsce(2027).has('2027-03-29')).toBe(true)
    expect(swietaWPolsce(2027).has('2027-05-27')).toBe(true)
  })

  it('Wigilia jest wolna dopiero od 2025 roku', () => {
    expect(swietaWPolsce(2024).has('2024-12-24')).toBe(false)
    expect(swietaWPolsce(2025).has('2025-12-24')).toBe(true)
  })
})

describe('czyDzienRoboczy', () => {
  it('poniedziałek–piątek bez świąt', () => {
    expect(czyDzienRoboczy('2026-12-14')).toBe(true) // poniedziałek
    expect(czyDzienRoboczy('2026-12-12')).toBe(false) // sobota
    expect(czyDzienRoboczy('2026-12-13')).toBe(false) // niedziela
    expect(czyDzienRoboczy('2026-11-11')).toBe(false) // środa, Święto Niepodległości
  })
})

describe('przewidywanaWysylka', () => {
  it('pusta kolejka: dolna granica „Czasu realizacji”, dziś się nie liczy', () => {
    // Poniedziałek 14 grudnia + 3 dni robocze = czwartek 17 grudnia.
    expect(przewidywanaWysylka(plan('2026-12-14'), 1)).toBe('2026-12-17')
  })

  it('długa kolejka: liczba dni druku zaokrąglona w górę, przez weekend', () => {
    // 23 w kolejce + 2 nowe = 25 sztuk, 5 dziennie → 5 dni roboczych: 15–18 i poniedziałek 21.
    expect(przewidywanaWysylka(plan('2026-12-14', 23), 2)).toBe('2026-12-21')
    // 26 sztuk → 6 dni (zaokrąglenie w górę, nie w dół).
    expect(przewidywanaWysylka(plan('2026-12-14', 24), 2)).toBe('2026-12-22')
  })

  it('krótka kolejka nie skraca terminu poniżej „od” z Czasu realizacji', () => {
    expect(przewidywanaWysylka(plan('2026-12-14', 0, 100, 3), 1)).toBe('2026-12-17')
    expect(przewidywanaWysylka(plan('2026-12-14', 0, 100, 1), 1)).toBe('2026-12-15')
  })

  it('weekend: zamówienie z piątku i z soboty wychodzi w poniedziałek', () => {
    expect(przewidywanaWysylka(plan('2026-12-11', 0, 10, 1), 1)).toBe('2026-12-14')
    expect(przewidywanaWysylka(plan('2026-12-12', 0, 10, 1), 1)).toBe('2026-12-14')
  })

  it('święta: Wigilia i Boże Narodzenie się nie liczą', () => {
    // Wtorek 22.12: 23 (1), 24–27 wolne, 28 (2), 29 (3).
    expect(przewidywanaWysylka(plan('2026-12-22'), 1)).toBe('2026-12-29')
  })

  it('święta ruchome: Poniedziałek Wielkanocny i Boże Ciało', () => {
    expect(przewidywanaWysylka(plan('2027-03-26', 0, 10, 1), 1)).toBe('2027-03-30')
    expect(przewidywanaWysylka(plan('2026-06-03', 0, 10, 1), 1)).toBe('2026-06-05')
  })

  it('przełom roku: Nowy Rok i Trzech Króli', () => {
    // Środa 30.12: 31 (1), 1.01 wolne, weekend, 4 (2), 5 (3).
    expect(przewidywanaWysylka(plan('2026-12-30'), 1)).toBe('2027-01-05')
    // Czwarty dzień wypada w Trzech Króli — przechodzi na czwartek 7.01.
    expect(przewidywanaWysylka(plan('2026-12-30', 0, 5, 4), 1)).toBe('2027-01-07')
  })

  it('zła liczba sztuk w kolejce albo w zamówieniu liczy się jak zero / jedna sztuka', () => {
    expect(przewidywanaWysylka(plan('2026-12-14', -5), 0)).toBe('2026-12-17')
    expect(przewidywanaWysylka(plan('2026-12-14', Number.NaN), Number.NaN)).toBe('2026-12-17')
  })
})

describe('planWysylki', () => {
  it('bez „Ile rzeczy drukujesz dziennie” funkcja jest wyłączona', () => {
    const teraz = new Date('2026-12-14T10:00:00Z')
    expect(planWysylki({ teraz, sztukWKolejce: 3, dziennie: null, odDni: 3 })).toBeNull()
    expect(planWysylki({ teraz, sztukWKolejce: 3, dziennie: 0, odDni: 3 })).toBeNull()
  })

  it('dzień „dziś” w strefie Warszawy, nie UTC', () => {
    // 23:30 UTC 14 grudnia to już 15 grudnia w Polsce (UTC+1).
    const teraz = new Date('2026-12-14T23:30:00Z')
    expect(planWysylki({ teraz, sztukWKolejce: 3, dziennie: 4, odDni: 2 })).toEqual({
      dzis: '2026-12-15',
      sztukWKolejce: 3,
      dziennie: 4,
      odDni: 2,
    })
  })
})

describe('dzisWWarszawie', () => {
  it('zimą UTC+1, latem UTC+2', () => {
    expect(dzisWWarszawie(new Date('2026-12-14T22:59:00Z'))).toBe('2026-12-14')
    expect(dzisWWarszawie(new Date('2026-12-14T23:00:00Z'))).toBe('2026-12-15')
    expect(dzisWWarszawie(new Date('2026-06-30T22:30:00Z'))).toBe('2026-07-01')
  })
})

describe('opisDnia i zdanieOTerminie', () => {
  it('dzień tygodnia i miesiąc w dopełniaczu', () => {
    expect(opisDnia('2026-12-17', '2026-12-14')).toBe('czwartku 17 grudnia')
    expect(opisDnia('2026-12-16', '2026-12-14')).toBe('środy 16 grudnia')
  })

  it('z rokiem, gdy termin wypada w następnym roku', () => {
    expect(opisDnia('2027-01-05', '2026-12-30')).toBe('wtorku 5 stycznia 2027')
  })

  it('zdanie dla klienta', () => {
    expect(zdanieOTerminie('2026-12-18', '2026-12-14')).toBe(
      'Zamów dziś, wyślemy około piątku 18 grudnia.',
    )
  })
})
