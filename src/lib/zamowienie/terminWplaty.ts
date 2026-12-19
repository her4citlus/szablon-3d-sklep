/**
 * Ile dni klient ma na przelew, zanim sklep sam anuluje zamówienie (`PRZELEW_DNI_NA_WPLATE`
 * w `.env`, domyślnie 7). Osobny moduł bez importów serwerowych: liczbę pokazują regulamin,
 * dane do przelewu i e-maile, a anulowanie robią porządki (`@/lib/porzadki`).
 */
import { dniSlownie } from '@/lib/sklep/dokumenty'

export const DOMYSLNE_DNI_NA_WPLATE = 7

export function dniNaWplate(): number {
  const n = Number(process.env.PRZELEW_DNI_NA_WPLATE)
  return Number.isInteger(n) && n >= 1 && n <= 60 ? n : DOMYSLNE_DNI_NA_WPLATE
}

/** Zdanie o terminie wpłaty — to samo w e-mailu i przy danych do przelewu na stronie. */
export const zdanieOTerminieWplaty = (): string =>
  `Wpłać w ciągu ${dniSlownie(dniNaWplate())} od złożenia zamówienia. Po tym terminie nieopłacone zamówienie anulujemy.`
