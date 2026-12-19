// @vitest-environment node
/**
 * Bezpieczeństwo startu: w produkcji pod publicznym https bez jawnego `ZAUFANE_PROXY`
 * sklep nie startuje (za proxy wszyscy klienci dzieliliby jeden limit prób). Jawne 0 to świadoma
 * decyzja — tylko ostrzeżenie. Rozwój lokalny, testy i budowanie startują jak dotąd.
 */
import { describe, expect, it } from 'vitest'

import {
  bledyStartuProdukcji,
  sprawdzProxy,
  wymagajBezpiecznegoSrodowiska,
} from '@/lib/bezpieczenstwo/srodowisko.mjs'

const PRODUKCJA = {
  NODE_ENV: 'production',
  PAYLOAD_SECRET: 'a'.repeat(40),
  NEXT_PUBLIC_SERVER_URL: 'https://sklep.example.pl',
}

describe('ZAUFANE_PROXY przy starcie produkcji', () => {
  it('brak ZAUFANE_PROXY pod publicznym https zatrzymuje start z podpowiedzią', () => {
    expect(bledyStartuProdukcji(PRODUKCJA).join()).toMatch(/ZAUFANE_PROXY=1/)
    expect(() => wymagajBezpiecznegoSrodowiska(PRODUKCJA)).toThrow(/ZAUFANE_PROXY/)
    expect(() => wymagajBezpiecznegoSrodowiska({ ...PRODUKCJA, ZAUFANE_PROXY: '  ' })).toThrow(
      /ZAUFANE_PROXY/,
    )
  })

  it('jawne 1 albo 0 pozwala wystartować (0 zostaje ostrzeżeniem w sprawdz-wdrozenie)', () => {
    expect(bledyStartuProdukcji({ ...PRODUKCJA, ZAUFANE_PROXY: '1' })).toEqual([])
    expect(bledyStartuProdukcji({ ...PRODUKCJA, ZAUFANE_PROXY: '0' })).toEqual([])
    expect(sprawdzProxy({ ...PRODUKCJA, ZAUFANE_PROXY: '0' }).poziom).toBe('ostrzezenie')
  })

  it('niepoprawna wartość też zatrzymuje start', () => {
    expect(bledyStartuProdukcji({ ...PRODUKCJA, ZAUFANE_PROXY: 'tak' }).join()).toMatch(
      /ZAUFANE_PROXY musi być liczbą/,
    )
  })

  it('rozwój, testy, budowanie i próba produkcji lokalnie startują bez ZAUFANE_PROXY', () => {
    expect(() =>
      wymagajBezpiecznegoSrodowiska({ ...PRODUKCJA, NODE_ENV: 'development' }),
    ).not.toThrow()
    expect(() => wymagajBezpiecznegoSrodowiska({ ...PRODUKCJA, NODE_ENV: 'test' })).not.toThrow()
    expect(() =>
      wymagajBezpiecznegoSrodowiska({ ...PRODUKCJA, NEXT_PHASE: 'phase-production-build' }),
    ).not.toThrow()
    expect(
      bledyStartuProdukcji({
        ...PRODUKCJA,
        NEXT_PUBLIC_SERVER_URL: 'http://localhost:3210',
        PROBA_PRODUKCJI_LOKALNIE: '1',
      }),
    ).toEqual([])
  })
})
