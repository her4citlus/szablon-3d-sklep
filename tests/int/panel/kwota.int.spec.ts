// @vitest-environment node
/**
 * Kwoty w panelu: sprzedawca wpisuje złote („49,50”), w bazie zostają grosze (4950).
 * Zapis niejednoznaczny albo błędny jest odrzucany z komunikatem — nigdy przeliczany po cichu.
 */
import { describe, expect, it } from 'vitest'

import { MAKS_GROSZY, czytajKwote, kwotaDoPola, walidujGrosze } from '@/panel/kwota/kwota'

const grosze = (tekst: string): number | null => {
  const wynik = czytajKwote(tekst)
  if (!wynik.ok) throw new Error(`„${tekst}” odrzucone: ${wynik.blad}`)
  return wynik.grosze
}

const blad = (tekst: string): string => {
  const wynik = czytajKwote(tekst)
  if (wynik.ok) throw new Error(`„${tekst}” przyjęte jako ${String(wynik.grosze)} gr`)
  return wynik.blad
}

describe('czytajKwote — poprawne zapisy w złotych', () => {
  it('przecinek i kropka jako znak dziesiętny dają te same grosze', () => {
    expect(grosze('49,50')).toBe(4950)
    expect(grosze('49.50')).toBe(4950)
    expect(grosze('49')).toBe(4900)
    expect(grosze('49,5')).toBe(4950)
    expect(grosze('0,99')).toBe(99)
    expect(grosze('0')).toBe(0)
  })

  it('tysiące oddzielone spacją (także niełamiącą) i dopisek „zł”', () => {
    expect(grosze('1 249,00')).toBe(124900)
    expect(grosze('1 249,00 zł')).toBe(124900)
    expect(grosze('12 345')).toBe(1234500)
    expect(grosze('  250,00  ')).toBe(25000)
    expect(grosze('16,99zł')).toBe(1699)
  })

  it('liczy dokładnie, bez błędów zaokrągleń liczb zmiennoprzecinkowych', () => {
    expect(grosze('0,29')).toBe(29)
    expect(grosze('1,15')).toBe(115)
    expect(grosze('4,35')).toBe(435)
    expect(grosze('999 999,99')).toBe(MAKS_GROSZY)
  })

  it('puste pole to brak kwoty, a nie zero', () => {
    expect(grosze('')).toBeNull()
    expect(grosze('   ')).toBeNull()
  })
})

describe('czytajKwote — zapisy odrzucane z komunikatem', () => {
  it('kropka i przecinek naraz („1.234,50”) — niejednoznaczne', () => {
    expect(blad('1.234,50')).toMatch(/kropk|przecin/i)
    expect(blad('1,234.50')).toMatch(/kropk|przecin/i)
    expect(blad('1.234.567')).toMatch(/kropk|przecin/i)
  })

  it('trzy cyfry po przecinku („12,345”) — może chodzić o tysiące', () => {
    const komunikat = blad('12,345')
    expect(komunikat).toMatch(/dwie cyfry/)
    expect(komunikat).toContain('12 345')
    expect(blad('1.234')).toMatch(/dwie cyfry/)
    expect(blad('49,505')).toMatch(/dwie cyfry/)
  })

  it('litery, znaki spoza kwoty i ujemne kwoty', () => {
    expect(blad('abc')).toMatch(/cyfr/)
    expect(blad('49,5O')).toMatch(/cyfr/)
    expect(blad('12e3')).toMatch(/cyfr/)
    expect(blad('-5')).toMatch(/ujemn/)
    expect(blad('−5,00')).toMatch(/ujemn/)
  })

  it('spacje tylko między tysiącami', () => {
    expect(blad('12 34')).toMatch(/tysi/)
    expect(blad('1 2 3')).toMatch(/tysi/)
  })

  it('kwota ponad limit', () => {
    expect(blad('1 000 000,00')).toMatch(/za duża/i)
    expect(blad('99999999999999999999')).toMatch(/za duża/i)
  })

  it('sam separator bez cyfr', () => {
    expect(blad(',')).toMatch(/cyfr/)
    expect(blad('zł')).toMatch(/cyfr/)
  })
})

describe('kwotaDoPola', () => {
  it('grosze jako złote z przecinkiem i spacją tysięcy', () => {
    expect(kwotaDoPola(4950)).toBe('49,50')
    expect(kwotaDoPola(124900)).toBe('1 249,00')
    expect(kwotaDoPola(0)).toBe('0,00')
    expect(kwotaDoPola(null)).toBe('')
    expect(kwotaDoPola(undefined)).toBe('')
  })

  it('zapis z pola czyta się z powrotem na te same grosze', () => {
    for (const g of [0, 1, 99, 4950, 124900, 1234567, MAKS_GROSZY]) {
      expect(grosze(kwotaDoPola(g))).toBe(g)
    }
  })
})

describe('walidujGrosze — walidacja serwera (także zapisów przez API)', () => {
  it('przyjmuje całe nieujemne grosze', () => {
    expect(walidujGrosze(0)).toBe(true)
    expect(walidujGrosze(4950)).toBe(true)
    expect(walidujGrosze(MAKS_GROSZY)).toBe(true)
  })

  it('puste: dozwolone, chyba że pole jest wymagane', () => {
    expect(walidujGrosze(null)).toBe(true)
    expect(walidujGrosze(undefined)).toBe(true)
    expect(walidujGrosze(null, { required: true })).toEqual(expect.stringMatching(/Podaj/))
  })

  it('odrzuca ujemne, ułamki grosza, za duże i nie-liczby', () => {
    expect(walidujGrosze(-1)).toEqual(expect.stringMatching(/ujemn/))
    expect(walidujGrosze(49.5)).toEqual(expect.stringMatching(/grosz/))
    expect(walidujGrosze(MAKS_GROSZY + 1)).toEqual(expect.stringMatching(/za duża/i))
    expect(walidujGrosze(Number.NaN)).toEqual(expect.any(String))
    expect(walidujGrosze(Number.POSITIVE_INFINITY)).toEqual(expect.any(String))
    expect(walidujGrosze('4950')).toEqual(expect.any(String))
  })
})
