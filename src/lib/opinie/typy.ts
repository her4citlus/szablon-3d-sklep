/**
 * Typy opinii dla witryny. Bez importów serwerowych.
 */
import type { IdDokumentu } from '@/lib/zamowienie/typy'
import type { StanOpinii } from './stany'
import type { BledyOpinii } from './walidacja'

/** Opinia pokazywana na stronie produktu (tylko pola publiczne). */
export interface OpiniaWidok {
  id: IdDokumentu
  ocena: number
  tresc: string
  podpis: string
  /** Data wystawienia (ISO 8601). */
  data: string
  odpowiedz: string | null
}

/** Opinie produktu: średnia i liczba wszystkich widocznych, lista najnowszych. */
export interface OpinieProduktu {
  liczba: number
  srednia: number
  opinie: OpiniaWidok[]
}

/** Pozycja wysłanego zamówienia, którą kupujący może ocenić (jedna na produkt). */
export interface PozycjaDoOceny {
  produktId: IdDokumentu
  nazwa: string
  /** Opinia już wystawiona z tego zamówienia albo null. */
  opinia: { ocena: number; stan: StanOpinii } | null
}

/** Dane sekcji „Oceń zakup” na stronie zamówienia. */
export interface OcenaZamowienia {
  zamowienieId: IdDokumentu
  /** Podpis proponowany w formularzu: imię i pierwsza litera nazwiska z adresu dostawy. */
  podpisDomyslny: string
  pozycje: PozycjaDoOceny[]
}

/**
 * Wynik `POST /api/zamowienie/:id/opinia`:
 * - `zapisano` — opinia zapisana, czeka na zatwierdzenie przez sklep (201);
 * - `bledy` — błędy pól formularza (400);
 * - `blad` — błąd ogólny (400, 404, 409, 413, 429, 500; 0 — brak odpowiedzi).
 */
export type WynikOpinii =
  | { rodzaj: 'zapisano'; opinia: { id: IdDokumentu; ocena: number; stan: StanOpinii } }
  | { rodzaj: 'bledy'; komunikat: string; bledy: BledyOpinii }
  | { rodzaj: 'blad'; komunikat: string; status: number }
