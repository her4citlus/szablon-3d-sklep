/**
 * Granice miesięcy i kwartałów w czasie polskim (Europe/Warsaw), niezależnie od strefy serwera.
 * Czyste funkcje bez importów serwerowych — liczą je licznik limitu i statystyki pulpitu.
 */
import { STREFA_SKLEPU, poczatekDniaSklepu } from '@/panel/eksport/csv'

export interface MiesiacSklepu {
  rok: number
  /** 1–12. */
  miesiac: number
}

const formatMiesiaca = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  timeZone: STREFA_SKLEPU,
})

/** Rok i miesiąc danej chwili w czasie polskim (31 grudnia 23:30 UTC to już styczeń). */
export function miesiacSklepu(chwila: Date): MiesiacSklepu {
  const czesci = Object.fromEntries(
    formatMiesiaca.formatToParts(chwila).map((c) => [c.type, Number(c.value)]),
  )
  return { rok: czesci.year ?? 1970, miesiac: czesci.month ?? 1 }
}

/** Miesiąc przesunięty o `o` (może być ujemne): (2026, 1) − 1 → (2025, 12). */
export function przesunMiesiac({ rok, miesiac }: MiesiacSklepu, o: number): MiesiacSklepu {
  const indeks = rok * 12 + (miesiac - 1) + o
  return { rok: Math.floor(indeks / 12), miesiac: (indeks % 12) + 1 }
}

/** Północ pierwszego dnia miesiąca w czasie polskim. */
export function poczatekMiesiaca({ rok, miesiac }: MiesiacSklepu): Date {
  const dzien = `${String(rok).padStart(4, '0')}-${String(miesiac).padStart(2, '0')}-01`
  const poczatek = poczatekDniaSklepu(dzien)
  if (!poczatek) throw new Error(`Nieprawidłowy miesiąc: ${dzien}`)
  return poczatek
}

export interface KwartalSklepu {
  rok: number
  numer: 1 | 2 | 3 | 4
  /** Pierwsza chwila kwartału. */
  od: Date
  /** Pierwsza chwila następnego kwartału (granica wyłączna). */
  do: Date
}

/** Kwartał kalendarzowy, w którym leży `teraz`, z granicami w czasie polskim. */
export function kwartalSklepu(teraz: Date): KwartalSklepu {
  const { rok, miesiac } = miesiacSklepu(teraz)
  const numer = (Math.floor((miesiac - 1) / 3) + 1) as KwartalSklepu['numer']
  const pierwszy = { rok, miesiac: (numer - 1) * 3 + 1 }
  return {
    rok,
    numer,
    od: poczatekMiesiaca(pierwszy),
    do: poczatekMiesiaca(przesunMiesiac(pierwszy, 3)),
  }
}

const NAZWY_MIESIECY = [
  'styczeń',
  'luty',
  'marzec',
  'kwiecień',
  'maj',
  'czerwiec',
  'lipiec',
  'sierpień',
  'wrzesień',
  'październik',
  'listopad',
  'grudzień',
] as const

/** „grudzień 2026”. */
export const nazwaMiesiaca = ({ rok, miesiac }: MiesiacSklepu): string =>
  `${NAZWY_MIESIECY[miesiac - 1] ?? ''} ${rok}`
