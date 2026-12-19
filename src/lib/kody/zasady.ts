/**
 * Kody na darmową dostawę — zasady wspólne dla panelu, serwera i formularza zamówienia.
 * Czyste funkcje bez importów serwerowych.
 *
 * Kod zeruje wyłącznie koszt dostawy. Kodów obniżających ceny produktów sklep świadomie nie ma:
 * przy obniżce ceny trzeba by pokazywać najniższą cenę z ostatnich 30 dni przed obniżką.
 *
 * Każdy nieważny kod (nieistniejący, wyłączony, wygasły, przed terminem, wyczerpany) dostaje tę samą
 * odpowiedź — klient nie dowie się, czy kod w ogóle istnieje. Osobne powody są tylko dla kodu, który
 * działa, ale nie pasuje do koszyka (za mała wartość) albo do wybranej dostawy; bez kwot i nazw.
 */
import { z } from 'zod'

/** Kod w bazie: same wielkie litery i cyfry, 4–20 znaków (np. „DISCORD2026”). */
export const WZOR_KODU = /^[A-Z0-9]{4,20}$/
/** Dłuższego wpisu nie sprawdzamy w bazie — to na pewno nie kod. */
export const MAKS_DLUGOSC_WPISU = 40

export const KOMUNIKATY_KODU = {
  niewazny: 'Ten kod nie działa. Sprawdź, czy został wpisany bez błędów.',
  minimum: 'Ten kod działa dopiero przy wyższej wartości produktów w koszyku.',
  dostawa: 'Ten kod nie obejmuje wybranego sposobu dostawy.',
} as const

export type PowodOdmowyKodu = keyof typeof KOMUNIKATY_KODU

/** Wpis klienta albo sprzedawcy w zapisie sklepu: bez spacji, wielkimi literami. */
export function normalizujKod(wpis: unknown): string {
  return typeof wpis === 'string' ? wpis.replace(/\s+/g, '').toUpperCase() : ''
}

/** Pole `kodRabatowy` w danych zamówienia (`schematZamowienia`); puste = bez kodu. */
export const poleKoduRabatowego = z
  .string({ error: KOMUNIKATY_KODU.niewazny })
  .max(MAKS_DLUGOSC_WPISU, { error: KOMUNIKATY_KODU.niewazny })
  .optional()
  .transform((w) => normalizujKod(w) || undefined)

type IdDokumentu = number | string

/** Pola kodu potrzebne do oceny (dokument z bazy, `depth: 0`). */
export interface KodDoOceny {
  aktywny?: boolean | null
  waznyOd?: string | null
  waznyDo?: string | null
  limitUzyc?: number | null
  uzycia?: number | null
  minimalnaWartoscGrosze?: number | null
  dostawy?: (IdDokumentu | { id: IdDokumentu })[] | null
}

export interface WarunkiKodu {
  kwotaPozycjiGrosze: number
  /** Id wybranej metody dostawy; `null` — klient jeszcze nie wybrał (sprawdzenie w formularzu). */
  idDostawy: IdDokumentu | null
  teraz?: Date
}

export type OcenaKodu = { ok: true } | { ok: false; powod: PowodOdmowyKodu }

const czas = (iso: string | null | undefined): number | null => {
  if (!iso) return null
  const t = new Date(iso).getTime()
  return Number.isNaN(t) ? null : t
}

/** Czy kod sam w sobie działa teraz: włączony, w terminie i z wolnym użyciem. */
function czyKodDziala(kod: KodDoOceny, teraz: number): boolean {
  if (kod.aktywny !== true) return false
  const od = czas(kod.waznyOd)
  const doKiedy = czas(kod.waznyDo)
  if (od !== null && teraz < od) return false
  if (doKiedy !== null && teraz > doKiedy) return false
  const limit = kod.limitUzyc
  return typeof limit !== 'number' || (kod.uzycia ?? 0) < limit
}

/** Ocena kodu dla koszyka i dostawy. Brak kodu (`null`) to ta sama odmowa co kod wygasły. */
export function ocenKod(kod: KodDoOceny | null, warunki: WarunkiKodu): OcenaKodu {
  const teraz = (warunki.teraz ?? new Date()).getTime()
  if (!kod || !czyKodDziala(kod, teraz)) return { ok: false, powod: 'niewazny' }
  const minimum = kod.minimalnaWartoscGrosze
  if (typeof minimum === 'number' && warunki.kwotaPozycjiGrosze < minimum) {
    return { ok: false, powod: 'minimum' }
  }
  const dozwolone = (kod.dostawy ?? []).map((d) => String(typeof d === 'object' ? d.id : d))
  if (warunki.idDostawy != null && dozwolone.length > 0) {
    if (!dozwolone.includes(String(warunki.idDostawy))) return { ok: false, powod: 'dostawa' }
  }
  return { ok: true }
}
