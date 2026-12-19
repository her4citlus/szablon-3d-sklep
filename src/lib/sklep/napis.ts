/**
 * Własny napis na wydruku (personalizacja, np. imię na breloku). Czyste funkcje bez importów
 * serwerowych: te same reguły sprawdza strona produktu (przed dodaniem do koszyka), koszyk
 * (`src/collections/KoszykiNapis.ts`) i serwer przy składaniu zamówienia (`@/lib/zamowienie/pozycje`).
 *
 * Napis to jedna linia zwykłego tekstu: białe znaki na brzegach są przycinane, zapis normalizowany
 * (NFC — „ą” zawsze jako jeden znak), a znaki sterujące, końce wiersza i znaki niewidoczne
 * odrzucane. Długość liczymy w znakach (punktach kodowych), nie w jednostkach UTF-16.
 */

export const DOMYSLNA_ETYKIETA_NAPISU = 'Twój napis'
export const DOMYSLNY_LIMIT_NAPISU = 12
export const MIN_LIMIT_NAPISU = 1
export const MAKS_LIMIT_NAPISU = 40

/** Ustawienia napisu produktu po sprawdzeniu (opcja włączona). */
export interface UstawieniaNapisu {
  /** Etykieta pola widoczna dla klienta, np. „Imię na breloku”. */
  etykieta: string
  /** Najwięcej znaków napisu (1–40). */
  limit: number
  /** Dopłata za sztukę z napisem, w groszach (0 = bez dopłaty). */
  doplataGrosze: number
  /** Czy bez napisu nie da się dodać produktu do koszyka. */
  wymagany: boolean
}

/** Grupa `wlasnyNapis` z dokumentu produktu (pola mogą być puste w starszych produktach). */
export interface PoleNapisuProduktu {
  wlaczony?: boolean | null
  etykieta?: string | null
  limitZnakow?: number | null
  doplataGrosze?: number | null
  wymagany?: boolean | null
}

const liczbaCalkowita = (w: unknown): number | null =>
  typeof w === 'number' && Number.isFinite(w) ? Math.round(w) : null

/** Ustawienia napisu z produktu albo `null`, gdy klient nie może podać napisu. */
export function ustawieniaNapisu(
  pole: PoleNapisuProduktu | null | undefined,
): UstawieniaNapisu | null {
  if (!pole?.wlaczony) return null
  const limit = liczbaCalkowita(pole.limitZnakow) ?? DOMYSLNY_LIMIT_NAPISU
  return {
    etykieta: pole.etykieta?.trim() || DOMYSLNA_ETYKIETA_NAPISU,
    limit: Math.min(Math.max(limit, MIN_LIMIT_NAPISU), MAKS_LIMIT_NAPISU),
    doplataGrosze: Math.max(liczbaCalkowita(pole.doplataGrosze) ?? 0, 0),
    wymagany: Boolean(pole.wymagany),
  }
}

/** Znaki sterujące (w tym końce wiersza i tabulator), niewidoczne i separatory linii/akapitu. */
const ZNAKI_ZAKAZANE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u

/** Liczba znaków napisu (emoji i litery z ogonkiem liczą się jako jeden). */
export const dlugoscNapisu = (tekst: string): number => [...tekst].length

/** Przycięty i znormalizowany napis albo `null`, gdy nic nie wpisano. Nie sprawdza reguł. */
export function normalizujNapis(surowy: unknown): string | null {
  if (typeof surowy !== 'string') return null
  const tekst = surowy.normalize('NFC').trim()
  return tekst === '' ? null : tekst
}

export type WynikNapisu = { ok: true; napis: string | null } | { ok: false; blad: string }

export const KOMUNIKAT_NAPIS_WYMAGANY = 'Wpisz napis — bez niego nie wydrukujemy tego produktu.'
export const KOMUNIKAT_BEZ_NAPISU = 'Ten produkt nie ma opcji własnego napisu.'
export const KOMUNIKAT_ZNAKI_NAPISU =
  'Napis może mieć tylko jedną linię zwykłego tekstu, bez tabulatorów i znaków specjalnych.'

/**
 * Sprawdza napis klienta dla produktu z podanymi ustawieniami (`null` = produkt bez tej opcji).
 * Wynik `napis: null` znaczy „bez napisu”.
 */
export function sprawdzNapis(surowy: unknown, ustawienia: UstawieniaNapisu | null): WynikNapisu {
  if (surowy !== undefined && surowy !== null && typeof surowy !== 'string') {
    return { ok: false, blad: 'Nieprawidłowy napis.' }
  }
  const napis = normalizujNapis(surowy)
  if (napis === null) {
    return ustawienia?.wymagany
      ? { ok: false, blad: KOMUNIKAT_NAPIS_WYMAGANY }
      : { ok: true, napis: null }
  }
  if (!ustawienia) return { ok: false, blad: KOMUNIKAT_BEZ_NAPISU }
  if (ZNAKI_ZAKAZANE.test(napis)) return { ok: false, blad: KOMUNIKAT_ZNAKI_NAPISU }
  if (dlugoscNapisu(napis) > ustawienia.limit) {
    return { ok: false, blad: `Napis może mieć najwyżej ${ustawienia.limit} znaków.` }
  }
  return { ok: true, napis }
}

/** Cena sztuki z dopłatą za napis (dopłata tylko wtedy, gdy napis jest wpisany). */
export function cenaZNapisem(
  cenaGrosze: number,
  ustawienia: UstawieniaNapisu | null,
  napis: string | null | undefined,
): number {
  return cenaGrosze + (ustawienia && napis ? ustawienia.doplataGrosze : 0)
}

/** Napis do list pozycji („Grafit · napis „ALA””) albo `null`, gdy pozycja go nie ma. */
export function opisNapisu(napis: string | null | undefined): string | null {
  return napis ? `napis „${napis}”` : null
}
