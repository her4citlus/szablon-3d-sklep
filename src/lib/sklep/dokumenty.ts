/**
 * Kawałki tekstu stron Kontakt, Regulamin, Zwroty i reklamacje, Polityka prywatności oraz karty
 * produktu, liczone z ustawień sklepu. Zasada: puste pole ustawień nie zostawia nawiasów do
 * uzupełnienia — zdanie znika albo brzmi neutralnie. Czyste funkcje bez importów serwerowych.
 */
import { adresSprzedawcy } from './sprzedawca'
import type { Dostawa, Sprzedawca, ZasadyZwrotow } from './typy'

/** „1 dzień”, „14 dni”. */
export function dniSlownie(dni: number): string {
  return dni === 1 ? '1 dzień' : `${dni} dni`
}

/**
 * Zdanie o zwrotach na karcie produktu — ta sama liczba dni co na stronie Zwroty i reklamacje.
 * Bez druku z pliku klienta (Treści sklepu) zdanie o wydrukach z pliku znika.
 */
export function zdanieOOdstapieniu(zwroty: ZasadyZwrotow, drukZPliku = true): string {
  const zdanie = `Masz ${dniSlownie(zwroty.dniNaOdstapienie)} od otrzymania paczki na odstąpienie od umowy bez podania przyczyny.`
  return drukZPliku ? `${zdanie} Nie dotyczy to wydruków z Twojego pliku.` : zdanie
}

/** Adres do zwrotów: własny z ustawień, a bez niego nazwa i adres sprzedawcy; null, gdy nie ma żadnego. */
export function adresZwrotow(zwroty: ZasadyZwrotow, sprzedawca: Sprzedawca | null): string | null {
  if (zwroty.adres) return zwroty.adres
  const adres = sprzedawca ? adresSprzedawcy(sprzedawca) : null
  return adres && sprzedawca ? `${sprzedawca.nazwa}, ${adres}` : null
}

/** Operatorzy płatności online według dostawcy (src/platnosci); przelew i płatność testowa go nie mają. */
const OPERATORZY: Readonly<Record<string, string>> = {
  stripe: 'Stripe',
  przelewy24: 'Przelewy24',
  payu: 'PayU',
}

/** Nazwy operatorów płatności online dostępnych w sklepie, bez powtórzeń. */
export function operatorzyPlatnosci(idDostawcow: readonly string[]): string[] {
  return [
    ...new Set(idDostawcow.map((id) => OPERATORZY[id]).filter((n): n is string => Boolean(n))),
  ]
}

const DATA_DOKUMENTU = new Intl.DateTimeFormat('pl-PL', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Europe/Warsaw',
})

/** „1 stycznia 2027” z daty w ustawieniach; null, gdy brak albo zła data. */
export function dataDokumentu(iso: string | null): string | null {
  if (!iso) return null
  const data = new Date(iso)
  return Number.isNaN(data.getTime()) ? null : DATA_DOKUMENTU.format(data)
}

/** Lista słowami: „a”, „a i b”, „a, b i c”. */
export function wyliczenie(elementy: readonly string[]): string {
  if (elementy.length <= 1) return elementy[0] ?? ''
  return `${elementy.slice(0, -1).join(', ')} i ${elementy[elementy.length - 1]}`
}

/** Czas dostawy z miejscem odbioru, jeśli sprzedawca je podał, np. „po umówieniu, Kraków, ul. Długa 1”. */
export function czasIMiejsceDostawy(dostawa: Pick<Dostawa, 'czas' | 'miejsce'>): string {
  return dostawa.miejsce ? `${dostawa.czas}, ${dostawa.miejsce}` : dostawa.czas
}
