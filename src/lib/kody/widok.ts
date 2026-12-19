/**
 * Kod na darmową dostawę w widokach zamówienia: strona zamówienia, konto, panel, e-maile, CSV.
 * Czyste funkcje bez importów serwerowych.
 */
import { formatujCene } from '@/lib/sklep/waluta'
import type { Order } from '@/payload-types'

export interface KodRabatowyWidok {
  kod: string
  ulgaGrosze: number
}

/** Kod z zamówienia albo `null`, gdy zamówienie powstało bez kodu. */
export function kodRabatowyWidok(zamowienie: Pick<Order, 'kodRabatowy'>): KodRabatowyWidok | null {
  const kod = zamowienie.kodRabatowy?.kod
  return kod ? { kod, ulgaGrosze: zamowienie.kodRabatowy?.ulgaGrosze ?? 0 } : null
}

/** Dopisek przy dostawie: „kod DISCORD2026”. */
export const dopisekKodu = (kod: KodRabatowyWidok | null): string => (kod ? `kod ${kod.kod}` : '')

/** Etykieta kosztu dostawy w podsumowaniu: „Dostawa” albo „Dostawa · kod DISCORD2026”. */
export const etykietaDostawy = (kod: KodRabatowyWidok | null, nazwa = 'Dostawa'): string =>
  kod ? `${nazwa} · ${dopisekKodu(kod)}` : nazwa

/** Wiersz e-maila pod kosztem dostawy; pusta lista, gdy bez kodu. */
export function liniaKoduWMailu(zamowienie: Pick<Order, 'kodRabatowy'>): string[] {
  const kod = kodRabatowyWidok(zamowienie)
  return kod
    ? [`Kod na darmową dostawę: ${kod.kod} (dostawa taniej o ${formatujCene(kod.ulgaGrosze)})`]
    : []
}
