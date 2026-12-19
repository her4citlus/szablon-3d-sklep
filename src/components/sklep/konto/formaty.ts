import { czyStatusZamowienia, ETYKIETY_STATUSU } from '@/lib/zamowienie/statusy'
import type { Order } from '@/payload-types'

const DATA = new Intl.DateTimeFormat('pl-PL', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Europe/Warsaw',
})

/** „12 grudnia 2026” — daty zamówień w strefie sklepu, niezależnie od strefy serwera. */
export function formatujDate(iso: string | null | undefined): string {
  if (!iso) return ''
  const data = new Date(iso)
  return Number.isNaN(data.getTime()) ? '' : DATA.format(data)
}

/**
 * Etykieta stanu z jednego źródła (`ETYKIETY_STATUSU`): te same nazwy widzi klient w koncie,
 * na potwierdzeniu i w e-mailu. Nieznana wartość (np. stary stan wtyczki) daje `null`.
 */
export function nazwaStanu(stan: unknown): string | null {
  return czyStatusZamowienia(stan) ? ETYKIETY_STATUSU[stan] : null
}

/**
 * „Zamówienie W-2026-0001” — numer nadawany przez sklep (pole `numer`), ten sam co w tytule przelewu
 * i w e-mailach. Identyfikatora bazy (`id`) klient nie widzi.
 */
export function tytulZamowienia(zamowienie: { numer?: string | null }): string {
  const numer = zamowienie.numer?.trim()
  return numer ? `Zamówienie ${numer}` : 'Zamówienie bez numeru'
}

/** Liczba sztuk we wszystkich pozycjach zamówienia. */
export function sztukWZamowieniu(zamowienie: Pick<Order, 'items'>): number {
  return (zamowienie.items ?? []).reduce((suma, pozycja) => suma + (pozycja.quantity ?? 0), 0)
}
