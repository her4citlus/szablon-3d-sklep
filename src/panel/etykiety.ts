/**
 * Polskie nazwy używane w panelu sprzedawcy. Plik bez importów serwerowych — wolno go czytać
 * w komponentach klienckich.
 */
import type { IdDostawcy, StatusZamowienia } from '@/lib/zamowienie/statusy'

export const ETYKIETY_DOSTAWCY: Record<IdDostawcy, string> = {
  przelew: 'Przelew lub BLIK na telefon',
  testowy: 'Płatność testowa',
  stripe: 'Stripe (karta, BLIK)',
  przelewy24: 'Przelewy24',
  payu: 'PayU',
}

/** Nazwa przycisku, który wykonuje przejście do danego stanu. Przycisk mówi, co się stanie. */
export const NAZWY_PRZEJSC: Record<StatusZamowienia, string> = {
  'oczekuje-na-platnosc': 'Czeka na płatność',
  oplacone: 'Oznacz jako opłacone',
  'w-druku': 'Oznacz: w druku',
  wyslane: 'Oznacz jako wysłane',
  anulowane: 'Anuluj zamówienie',
}

/** Grupy menu panelu (kolejność w menu wynika z kolejności kolekcji w konfiguracji). */
export const GRUPY = {
  sprzedaz: 'Sprzedaż',
  katalog: 'Katalog',
  tresc: 'Treść',
  ustawienia: 'Ustawienia',
} as const

const formatDaty = new Intl.DateTimeFormat('pl-PL', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Warsaw',
})

/** „12 gru 2026, 21:05” w czasie polskim; pusty tekst dla braku albo złej daty. */
export function formatujDate(iso: string | null | undefined): string {
  if (!iso) return ''
  const data = new Date(iso)
  return Number.isNaN(data.getTime()) ? '' : formatDaty.format(data)
}
