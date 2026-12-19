// @vitest-environment node
/**
 * Czekanie przy resecie hasła bez wysyłki (waga LOW): stały czas równy średniej był
 * odróżnialny od prawdziwej wysyłki (ta ma rozrzut). Teraz średnia ± ok. 30% z `crypto`,
 * nigdy ponad `MAKS_CZAS_WYROWNANIA_MS`.
 */
import { afterEach, describe, expect, it } from 'vitest'

import {
  DOMYSLNY_CZAS_WYSYLKI_MS,
  MAKS_CZAS_WYROWNANIA_MS,
  ROZRZUT_CZEKANIA,
  czasCzekaniaResetu,
  czasDoWyrownania,
  wyzerujPomiarResetu,
  zapiszCzasWysylkiResetu,
} from '@/lib/bezpieczenstwo/czasResetu'

const PROBY = 500

afterEach(() => {
  wyzerujPomiarResetu()
})

function probki(): number[] {
  return Array.from({ length: PROBY }, () => czasCzekaniaResetu())
}

describe('czas czekania przy resecie bez wysyłki', () => {
  it('rozrzut ok. ±30%', () => {
    expect(ROZRZUT_CZEKANIA).toBeGreaterThanOrEqual(0.25)
    expect(ROZRZUT_CZEKANIA).toBeLessThanOrEqual(0.35)
  })

  it('wartość domyślna: w przedziale średnia ± rozrzut, całe milisekundy, nie zawsze ta sama', () => {
    const srednia = czasDoWyrownania()
    expect(srednia).toBe(DOMYSLNY_CZAS_WYSYLKI_MS)
    const wyniki = probki()
    for (const ms of wyniki) {
      expect(Number.isInteger(ms)).toBe(true)
      expect(ms).toBeGreaterThanOrEqual(Math.floor(srednia * (1 - ROZRZUT_CZEKANIA)))
      expect(ms).toBeLessThanOrEqual(Math.ceil(srednia * (1 + ROZRZUT_CZEKANIA)))
    }
    expect(new Set(wyniki).size).toBeGreaterThan(10)
    // Obie strony średniej.
    expect(wyniki.some((ms) => ms < srednia)).toBe(true)
    expect(wyniki.some((ms) => ms > srednia)).toBe(true)
  })

  it('górna granica 5 s zostaje zachowana', () => {
    zapiszCzasWysylkiResetu(10 * 60 * 1000)
    expect(czasDoWyrownania()).toBe(MAKS_CZAS_WYROWNANIA_MS)
    for (const ms of probki()) {
      expect(ms).toBeLessThanOrEqual(MAKS_CZAS_WYROWNANIA_MS)
      expect(ms).toBeGreaterThanOrEqual(
        Math.floor(MAKS_CZAS_WYROWNANIA_MS * (1 - ROZRZUT_CZEKANIA)),
      )
    }
  })

  it('średnia 0 ms: czekanie 0 ms', () => {
    zapiszCzasWysylkiResetu(0)
    expect(new Set(probki())).toEqual(new Set([0]))
  })
})
