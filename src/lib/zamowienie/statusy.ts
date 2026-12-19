/**
 * Statusy zamówienia i dozwolone przejścia. Plik bez importów serwerowych — wolno go używać
 * w komponentach klienckich (np. etykieta statusu na stronie potwierdzenia).
 *
 * Pole `status` kolekcji `orders` z wtyczki ecommerce (processing/completed/cancelled/refunded)
 * jest zastąpione tą listą: to samo pole, ta sama nazwa w bazie, inne wartości.
 */

export const STATUSY_ZAMOWIENIA = [
  'oczekuje-na-platnosc',
  'oplacone',
  'w-druku',
  'wyslane',
  'anulowane',
] as const

export type StatusZamowienia = (typeof STATUSY_ZAMOWIENIA)[number]

export const STATUS_POCZATKOWY: StatusZamowienia = 'oczekuje-na-platnosc'

export const ETYKIETY_STATUSU: Record<StatusZamowienia, string> = {
  'oczekuje-na-platnosc': 'Czeka na płatność',
  oplacone: 'Opłacone',
  'w-druku': 'W druku',
  wyslane: 'Wysłane',
  anulowane: 'Anulowane',
}

/**
 * Przejścia dozwolone administratorowi w panelu. Opłacenie przez webhook dostawcy idzie osobną,
 * atomową ścieżką (`src/platnosci/przejscieStanu.ts`) i dotyczy tylko `oczekuje-na-platnosc → oplacone`.
 * Nie da się przeskoczyć płatności (np. `oczekuje-na-platnosc → w-druku`).
 * Tabela nie zna wyjątku `anulowane → oplacone` — o przejścia konkretnego zamówienia pytaj
 * `dozwolonePrzejscia(zamowienie)`.
 */
export const DOZWOLONE_PRZEJSCIA: Record<StatusZamowienia, readonly StatusZamowienia[]> = {
  'oczekuje-na-platnosc': ['oplacone', 'anulowane'],
  oplacone: ['w-druku', 'wyslane', 'anulowane'],
  'w-druku': ['wyslane', 'anulowane'],
  wyslane: [],
  anulowane: [],
}

/** Znaczniki zapisywane przez serwer, które pozwalają przywrócić anulowane zamówienie. */
export interface ZnacznikiPrzywrocenia {
  wplataDoWyjasnienia?: { otrzymanoO?: string | null } | null
  anulowanoAutomatycznieO?: string | null
}

/** Anulowane zamówienie wolno przywrócić tylko, gdy przyszła za nie wpłata albo anulował je sklep (brak wpłaty w terminie). */
export function czyMoznaPrzywrocic(zamowienie: ZnacznikiPrzywrocenia): boolean {
  return (
    Boolean(zamowienie.wplataDoWyjasnienia?.otrzymanoO) ||
    Boolean(zamowienie.anulowanoAutomatycznieO)
  )
}

/**
 * Przejścia dozwolone dla konkretnego zamówienia: tabela plus wyjątek `anulowane → oplacone`.
 * Jedno źródło dla hooka kolekcji, przycisków panelu i endpointu przejść.
 */
export function dozwolonePrzejscia(
  zamowienie: { status?: unknown } & ZnacznikiPrzywrocenia,
): readonly StatusZamowienia[] {
  if (!czyStatusZamowienia(zamowienie.status)) return []
  if (zamowienie.status === 'anulowane' && czyMoznaPrzywrocic(zamowienie)) return ['oplacone']
  return DOZWOLONE_PRZEJSCIA[zamowienie.status]
}

export function czyStatusZamowienia(wartosc: unknown): wartosc is StatusZamowienia {
  return typeof wartosc === 'string' && (STATUSY_ZAMOWIENIA as readonly string[]).includes(wartosc)
}

/** Identyfikatory wszystkich dostawców znanych kodowi (także tych bez kluczy). */
export const ID_DOSTAWCOW = ['przelew', 'testowy', 'stripe', 'przelewy24', 'payu'] as const
export type IdDostawcy = (typeof ID_DOSTAWCOW)[number]
