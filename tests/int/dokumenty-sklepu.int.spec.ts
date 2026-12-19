// @vitest-environment node
/**
 * Czyste funkcje stron Kontakt, Regulamin, Zwroty i Polityka prywatności (src/lib/sklep/dokumenty.ts):
 * puste pole ustawień nie daje nawiasów ani „[uzupełnij]”, tylko pomija zdanie albo mówi neutralnie;
 * karta produktu i strona zwrotów biorą liczbę dni z tego samego pola.
 */
import { describe, expect, it } from 'vitest'

import {
  adresZwrotow,
  czasIMiejsceDostawy,
  dataDokumentu,
  dniSlownie,
  operatorzyPlatnosci,
  wyliczenie,
  zdanieOOdstapieniu,
} from '@/lib/sklep/dokumenty'
import type { Dostawa, Sprzedawca, ZasadyZwrotow } from '@/lib/sklep/typy'

const ZWROTY: ZasadyZwrotow = {
  dniNaOdstapienie: 14,
  kosztOdeslania: 'klient',
  adres: null,
  obowiazujeOd: null,
}
const SPRZEDAWCA: Sprzedawca = {
  nazwa: 'Perun Przykładowy',
  nip: null,
  ulica: 'ul. Przykładowa 1',
  kodPocztowy: '00-950',
  miasto: 'Przykładowo',
}

describe('zdanieOOdstapieniu (karta produktu)', () => {
  it('bierze liczbę dni z ustawień, tak jak strona zwrotów', () => {
    expect(zdanieOOdstapieniu(ZWROTY)).toContain('14 dni')
    expect(zdanieOOdstapieniu({ ...ZWROTY, dniNaOdstapienie: 30 })).toContain('30 dni')
    expect(zdanieOOdstapieniu({ ...ZWROTY, dniNaOdstapienie: 30 })).not.toContain('14')
  })

  it('nie ma nawiasów kwadratowych', () => {
    expect(zdanieOOdstapieniu(ZWROTY)).not.toMatch(/\[|\]/)
  })
})

describe('dniSlownie', () => {
  it('odmienia „dzień”', () => {
    expect(dniSlownie(1)).toBe('1 dzień')
    expect(dniSlownie(14)).toBe('14 dni')
    expect(dniSlownie(22)).toBe('22 dni')
  })
})

describe('adresZwrotow', () => {
  it('własny adres do zwrotów ma pierwszeństwo', () => {
    expect(
      adresZwrotow({ ...ZWROTY, adres: 'Magazyn, ul. Inna 2, 00-001 Przykładowo' }, SPRZEDAWCA),
    ).toBe('Magazyn, ul. Inna 2, 00-001 Przykładowo')
  })

  it('bez niego — nazwa i adres sprzedawcy', () => {
    expect(adresZwrotow(ZWROTY, SPRZEDAWCA)).toBe(
      'Perun Przykładowy, ul. Przykładowa 1, 00-950 Przykładowo',
    )
  })

  it('bez adresu sprzedawcy — null (strona mówi wtedy, że adres podamy w odpowiedzi)', () => {
    expect(adresZwrotow(ZWROTY, null)).toBeNull()
    expect(
      adresZwrotow(ZWROTY, { ...SPRZEDAWCA, ulica: null, kodPocztowy: null, miasto: null }),
    ).toBeNull()
  })
})

describe('operatorzyPlatnosci, dataDokumentu, wyliczenie', () => {
  it('tylko operatorzy płatności online, bez przelewu, płatności testowej i powtórzeń', () => {
    expect(operatorzyPlatnosci(['przelew', 'testowy'])).toEqual([])
    expect(operatorzyPlatnosci(['stripe', 'przelew', 'stripe', 'payu'])).toEqual(['Stripe', 'PayU'])
  })

  it('data po polsku w strefie sklepu; brak albo zła data = null', () => {
    expect(dataDokumentu('2027-01-01T00:00:00.000Z')).toBe('1 stycznia 2027')
    expect(dataDokumentu(null)).toBeNull()
    expect(dataDokumentu('nie-data')).toBeNull()
  })

  it('wylicza słowami', () => {
    expect(wyliczenie([])).toBe('')
    expect(wyliczenie(['a'])).toBe('a')
    expect(wyliczenie(['a', 'b'])).toBe('a i b')
    expect(wyliczenie(['a', 'b', 'c'])).toBe('a, b i c')
  })
})

describe('czasIMiejsceDostawy', () => {
  const odbior: Dostawa = {
    id: 'odbior',
    nazwa: 'Odbiór osobisty',
    cenaGrosze: 0,
    czas: 'po umówieniu',
    miejsce: null,
    wymagaPunktu: false,
  }

  it('bez miejsca — sam czas', () => {
    expect(czasIMiejsceDostawy(odbior)).toBe('po umówieniu')
  })

  it('z miejscem — czas i miejsce odbioru', () => {
    expect(czasIMiejsceDostawy({ ...odbior, miejsce: 'Przykładowo, ul. Przykładowa 1' })).toBe(
      'po umówieniu, Przykładowo, ul. Przykładowa 1',
    )
  })
})
