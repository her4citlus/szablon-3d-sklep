// @vitest-environment node
/**
 * Walidacja opinii kupującego (`src/lib/opinie/walidacja.ts`) i dane strukturalne oceny
 * (`src/lib/opinie/jsonld.ts`): czyste funkcje, bez bazy.
 */
import { describe, expect, it } from 'vitest'

import { ocenaJsonLd } from '@/lib/opinie/jsonld'
import {
  MAKS_DLUGOSC_TRESCI,
  oczyscTekst,
  podpisZAdresu,
  sprawdzOpinie,
} from '@/lib/opinie/walidacja'

const poprawna = { ocena: 5, tresc: 'Wazon dotarł cały, druk bardzo równy.', podpis: 'Anna K.' }

describe('oczyscTekst', () => {
  it('usuwa znaki sterujące i znaki kierunku tekstu, zostawia nowe wiersze', () => {
    const brudny = `Dobry\u0000 druk\u0007\r\nPolecam‮⁦ bardzo​`
    expect(oczyscTekst(brudny)).toBe('Dobry druk\nPolecam bardzo')
  })

  it('skraca serie pustych wierszy i spacji, obcina brzegi', () => {
    expect(oczyscTekst('  a\n\n\n\n b   c\t\td  ')).toBe('a\n\nb c d')
  })
})

describe('sprawdzOpinie', () => {
  it('przyjmuje poprawną opinię i zwraca oczyszczone dane', () => {
    const wynik = sprawdzOpinie({ ...poprawna, tresc: ` ${poprawna.tresc}\u0000 ` })
    expect(wynik).toEqual({ ok: true, dane: poprawna })
  })

  it.each([0, 6, 3.5, '5', null, Number.NaN])('odrzuca ocenę %s', (ocena) => {
    const wynik = sprawdzOpinie({ ...poprawna, ocena })
    expect(wynik.ok).toBe(false)
    if (!wynik.ok) expect(wynik.bledy.ocena).toBeTruthy()
  })

  it('odrzuca treść pustą po oczyszczeniu i dłuższą niż limit', () => {
    const pusta = sprawdzOpinie({ ...poprawna, tresc: '\u0000 ​ ' })
    const dluga = sprawdzOpinie({ ...poprawna, tresc: 'a'.repeat(MAKS_DLUGOSC_TRESCI + 1) })
    expect(pusta.ok || dluga.ok).toBe(false)
    if (!pusta.ok) expect(pusta.bledy.tresc).toBeTruthy()
    if (!dluga.ok) expect(dluga.bledy.tresc).toMatch(/600/)
  })

  it('treść liczy znaki, nie jednostki UTF-16 (emotka to jeden znak)', () => {
    const wynik = sprawdzOpinie({ ...poprawna, tresc: '🙂'.repeat(MAKS_DLUGOSC_TRESCI) })
    expect(wynik.ok).toBe(true)
  })

  it.each([
    ['Anna', 'Anna'],
    ['anna k', 'Anna K.'],
    ['Zofia-Maria Ż.', 'Zofia-Maria Ż.'],
  ])('podpis „%s” → „%s”', (podpis, oczekiwany) => {
    const wynik = sprawdzOpinie({ ...poprawna, podpis })
    expect(wynik).toEqual({ ok: true, dane: { ...poprawna, podpis: oczekiwany } })
  })

  it.each(['Anna Kowalska', 'anna@test.pl', 'Perun K. Nowak', '', 'A', '<b>Perun</b>', '600 100 200'])(
    'odrzuca podpis z pełnymi danymi albo nie-imię: „%s”',
    (podpis) => {
      const wynik = sprawdzOpinie({ ...poprawna, podpis })
      expect(wynik.ok).toBe(false)
      if (!wynik.ok) expect(wynik.bledy.podpis).toBeTruthy()
    },
  )

  it('odrzuca dane, które nie są obiektem', () => {
    expect(sprawdzOpinie(null).ok).toBe(false)
    expect(sprawdzOpinie([1, 2]).ok).toBe(false)
  })
})

describe('podpisZAdresu', () => {
  it('imię i pierwsza litera nazwiska z adresu dostawy', () => {
    expect(podpisZAdresu('anna', 'kowalska')).toBe('Anna K.')
    expect(podpisZAdresu('Perun', null)).toBe('Perun')
    expect(podpisZAdresu('Perun Paweł', 'Nowak')).toBe('Perun N.')
    expect(podpisZAdresu(null, 'Nowak')).toBe('')
  })
})

describe('ocenaJsonLd', () => {
  it('bez widocznych opinii nie dodaje oceny', () => {
    expect(ocenaJsonLd({ liczba: 0, srednia: 0 })).toEqual({})
  })

  it('z opiniami: AggregateRating ze średnią do jednego miejsca po przecinku', () => {
    expect(ocenaJsonLd({ liczba: 3, srednia: 4.666 })).toEqual({
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: '4.7',
        reviewCount: 3,
        bestRating: 5,
        worstRating: 1,
      },
    })
  })
})
