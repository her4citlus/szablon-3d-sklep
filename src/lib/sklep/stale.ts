/**
 * Stałe wspólne dla panelu (konfiguracja Payload) i witryny. Bez importów serwerowych.
 * Wartości akcentów i motywów pochodzą z docs/KIERUNEK.md.
 */

export const MOTYWY = ['jasny', 'nocny'] as const
export type Motyw = (typeof MOTYWY)[number]

export const AKCENTY = [
  { nazwa: 'Pomarańcz', hex: '#FF5B24' },
  { nazwa: 'Żółty', hex: '#FFC421' },
  { nazwa: 'Kobalt', hex: '#2F5BFF' },
  { nazwa: 'Zieleń', hex: '#1FA971' },
  { nazwa: 'Róż', hex: '#FF6FAE' },
] as const
export type Akcent = (typeof AKCENTY)[number]['hex']

/** Wartość pola `name` typu wariantu „Kolor filamentu”. */
export const TYP_WARIANTU_KOLOR = 'kolor'
/** Wartość pola `name` typu wariantu „Rozmiar”. */
export const TYP_WARIANTU_ROZMIAR = 'rozmiar'

export const WZOR_HEX = /^#[0-9A-Fa-f]{6}$/

/** Ustawowe minimum dni na odstąpienie od umowy zawartej na odległość (ustawa o prawach konsumenta). */
export const MIN_DNI_NA_ODSTAPIENIE = 14
