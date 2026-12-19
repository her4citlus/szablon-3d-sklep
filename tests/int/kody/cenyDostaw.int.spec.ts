// @vitest-environment node
/**
 * Ceny opcji dostawy w formularzu zamówienia: ta sama wycena dla listy opcji i dla podsumowania.
 * Próg darmowej dostawy i kod na darmową dostawę zerują cenę, a stara cena zostaje do przekreślenia.
 */
import { describe, expect, it } from 'vitest'

import {
  cenaOpcjiDostawy,
  dostawaDoPodsumowania,
} from '@/components/sklep/zamowienie/kodWFormularzu'

const PACZKOMAT = { id: 'paczkomat', nazwa: 'InPost Paczkomat', cenaGrosze: 1699 }
const KURIER = { id: 'kurier', nazwa: 'Kurier', cenaGrosze: 1999 }
const ODBIOR = { id: 'odbior', nazwa: 'Odbiór osobisty', cenaGrosze: 0 }
const PROG = 25000

const warunki = (zmiany: Partial<Parameters<typeof cenaOpcjiDostawy>[1]> = {}) => ({
  kwotaPozycjiGrosze: 5900,
  darmowaOdGroszy: PROG,
  kod: null,
  ...zmiany,
})

describe('cenaOpcjiDostawy', () => {
  it('bez kodu i poniżej progu: zwykła cena, nic do przekreślenia', () => {
    expect(cenaOpcjiDostawy(PACZKOMAT, warunki())).toEqual({
      cenaGrosze: 1699,
      cenaPrzedGrosze: null,
      powod: null,
    })
  })

  it('próg darmowej dostawy zeruje każdą płatną opcję i zostawia starą cenę', () => {
    const w = warunki({ kwotaPozycjiGrosze: PROG })
    expect(cenaOpcjiDostawy(PACZKOMAT, w)).toEqual({
      cenaGrosze: 0,
      cenaPrzedGrosze: 1699,
      powod: 'prog',
    })
    expect(cenaOpcjiDostawy(KURIER, w)).toMatchObject({ cenaGrosze: 0, cenaPrzedGrosze: 1999 })
  })

  it('brak progu w ustawieniach: kwota koszyka nic nie zmienia', () => {
    const w = warunki({ kwotaPozycjiGrosze: 999_999, darmowaOdGroszy: null })
    expect(cenaOpcjiDostawy(PACZKOMAT, w).cenaGrosze).toBe(1699)
  })

  it('kod dla każdej dostawy zeruje wszystkie płatne opcje', () => {
    const w = warunki({ kod: { kod: 'PERUN2026', dostawy: null } })
    expect(cenaOpcjiDostawy(PACZKOMAT, w)).toEqual({
      cenaGrosze: 0,
      cenaPrzedGrosze: 1699,
      powod: 'kod',
    })
    expect(cenaOpcjiDostawy(KURIER, w)).toMatchObject({ cenaGrosze: 0, powod: 'kod' })
  })

  it('kod tylko dla kuriera: paczkomat zostaje w zwykłej cenie', () => {
    const w = warunki({ kod: { kod: 'PERUN2026', dostawy: ['kurier'] } })
    expect(cenaOpcjiDostawy(KURIER, w)).toMatchObject({ cenaGrosze: 0, powod: 'kod' })
    expect(cenaOpcjiDostawy(PACZKOMAT, w)).toEqual({
      cenaGrosze: 1699,
      cenaPrzedGrosze: null,
      powod: null,
    })
  })

  it('próg ma pierwszeństwo przed kodem (kod nie zużywa się, jak na serwerze)', () => {
    const w = warunki({ kwotaPozycjiGrosze: PROG, kod: { kod: 'PERUN2026', dostawy: null } })
    expect(cenaOpcjiDostawy(PACZKOMAT, w).powod).toBe('prog')
  })

  it('opcja bezpłatna z natury: nic do przekreślenia', () => {
    const w = warunki({ kwotaPozycjiGrosze: PROG, kod: { kod: 'PERUN2026', dostawy: null } })
    expect(cenaOpcjiDostawy(ODBIOR, w)).toEqual({
      cenaGrosze: 0,
      cenaPrzedGrosze: null,
      powod: null,
    })
  })
})

describe('dostawaDoPodsumowania', () => {
  it('bez wybranej dostawy: null', () => {
    expect(dostawaDoPodsumowania(null, warunki())).toBeNull()
  })

  it('ta sama cena co na liście opcji; kod tylko, gdy to on wyzerował dostawę', () => {
    const zKodem = warunki({ kod: { kod: 'PERUN2026', dostawy: null } })
    expect(dostawaDoPodsumowania(PACZKOMAT, zKodem)).toEqual({
      nazwa: 'InPost Paczkomat',
      cenaGrosze: 0,
      kod: 'PERUN2026',
    })
    const prog = warunki({ kwotaPozycjiGrosze: PROG, kod: { kod: 'PERUN2026', dostawy: null } })
    expect(dostawaDoPodsumowania(PACZKOMAT, prog)).toEqual({
      nazwa: 'InPost Paczkomat',
      cenaGrosze: 0,
      kod: null,
    })
    expect(dostawaDoPodsumowania(KURIER, warunki())).toEqual({
      nazwa: 'Kurier',
      cenaGrosze: 1999,
      kod: null,
    })
  })
})
