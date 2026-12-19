/**
 * Sprawdzenie pól tekstowych formularza „Druk z Twojego pliku”. Ta sama funkcja działa w przeglądarce
 * (błędy przy polach przed wysłaniem) i na serwerze (endpoint sprawdza wszystko od nowa).
 * Plik bez importów serwerowych. Sam plik modelu sprawdza `./plik.ts`.
 */
import { KOLOR_DOWOLNY, MAKS_EMAIL, MAKS_IMIE, MAKS_SZTUK, MAKS_UWAG, MIN_SZTUK } from './stale'

export type PoleZapytania = 'plik' | 'kolor' | 'ilosc' | 'uwagi' | 'imie' | 'email' | 'zgoda'
export type BledyZapytania = Partial<Record<PoleZapytania, string>>

export interface DaneZapytania {
  kolor: string
  ilosc: number
  uwagi: string
  imie: string
  email: string
}

/** Surowe wartości z formularza (FormData albo stan formularza w przeglądarce). */
export interface SurowePola {
  kolor?: unknown
  ilosc?: unknown
  uwagi?: unknown
  imie?: unknown
  email?: unknown
  zgoda?: unknown
}

const WZOR_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const WZOR_ILOSCI = /^\d{1,3}$/
// Znaki sterujące (poza nową linią i tabulatorem w uwagach) nie mają czego szukać w tekście od klienta.
// Zakres znaków sterujących w wyrażeniu jest celowy: właśnie je usuwamy z tekstu.
const ZNAKI_STERUJACE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g

const tekst = (wartosc: unknown): string =>
  typeof wartosc === 'string' ? wartosc.replace(ZNAKI_STERUJACE, '').trim() : ''

const czyZgoda = (wartosc: unknown): boolean =>
  wartosc === true || wartosc === 'tak' || wartosc === 'on' || wartosc === 'true'

/**
 * `dozwoloneKolory` — identyfikatory kolorów sklepu (jako tekst); `KOLOR_DOWOLNY` jest zawsze dozwolony.
 * Błędy w kolejności pól formularza (pierwszy dostaje fokus).
 */
export function sprawdzPolaZapytania(
  pola: SurowePola,
  dozwoloneKolory: readonly string[],
): { ok: true; dane: DaneZapytania } | { ok: false; bledy: BledyZapytania } {
  const bledy: BledyZapytania = {}
  const kolor = tekst(pola.kolor)
  if (!kolor) bledy.kolor = 'Wybierz materiał i kolor.'
  else if (kolor !== KOLOR_DOWOLNY && !dozwoloneKolory.includes(kolor)) {
    bledy.kolor = 'Tego koloru nie ma już w sklepie. Wybierz inny.'
  }

  const iloscTekst = typeof pola.ilosc === 'number' ? String(pola.ilosc) : tekst(pola.ilosc)
  const ilosc = WZOR_ILOSCI.test(iloscTekst) ? Number(iloscTekst) : NaN
  if (!Number.isInteger(ilosc) || ilosc < MIN_SZTUK || ilosc > MAKS_SZTUK) {
    bledy.ilosc = `Podaj liczbę sztuk od ${MIN_SZTUK} do ${MAKS_SZTUK}.`
  }

  const uwagi = tekst(pola.uwagi)
  if (uwagi.length > MAKS_UWAG) {
    bledy.uwagi = `Uwagi mogą mieć najwyżej ${MAKS_UWAG} znaków (teraz: ${uwagi.length}).`
  }

  const imie = tekst(pola.imie).replace(/\s+/g, ' ')
  if (!imie) bledy.imie = 'Podaj imię.'
  else if (imie.length > MAKS_IMIE) bledy.imie = `Imię może mieć najwyżej ${MAKS_IMIE} znaków.`

  const email = tekst(pola.email).toLowerCase()
  if (!email) bledy.email = 'Podaj adres e-mail — na niego wyślemy wycenę.'
  else if (email.length > MAKS_EMAIL || !WZOR_EMAIL.test(email)) {
    bledy.email = 'Podaj adres e-mail w postaci nazwa@domena.pl.'
  }

  if (!czyZgoda(pola.zgoda)) bledy.zgoda = 'Zaznacz zgodę — bez niej nie przygotujemy wyceny.'

  if (Object.keys(bledy).length > 0) return { ok: false, bledy }
  return { ok: true, dane: { kolor, ilosc, uwagi, imie, email } }
}
