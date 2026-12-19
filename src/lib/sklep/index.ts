/**
 * Warstwa danych witryny — jedyne wejście dla komponentów wyglądu.
 *
 * Funkcje serwerowe (używaj w Server Components, route handlerach, server actions).
 * Wyniki są cache'owane przez `unstable_cache` pod znacznikiem `sklep`; każda zmiana w panelu
 * unieważnia cache (hooki z `./odswiezanie.ts`). Typy zwracane: `./typy.ts`.
 *
 * `formatujCene` i stałe (`./waluta`, `./stale`) można importować także w komponentach klienckich,
 * ale bezpośrednio z tych plików, nie z tego modułu.
 */
import configPromise from '@payload-config'
import { unstable_cache } from 'next/cache'
import { getPayload } from 'payload'

import { ZNACZNIK_SKLEPU } from './odswiezanie'
import type {
  Dostawy,
  FiltryProduktow,
  Kategoria,
  Produkt,
  ProduktSkrot,
  Pytanie,
  Ustawienia,
} from './typy'
import {
  zapytajDostawy,
  zapytajKategorie,
  zapytajProdukt,
  zapytajProdukty,
  zapytajPytania,
  zapytajUstawienia,
} from './zapytania'

export type * from './typy'
export { formatujCene } from './waluta'

const payloadSklepu = () => getPayload({ config: configPromise })

/**
 * Wersja kształtu danych w cache. Podbij ją przy każdej zmianie typów z `./typy.ts`: cache Next
 * (`.next/cache`) przeżywa restart i `next build`, a stary wpis bez nowych pól wywraca strony.
 * 2 — ustawienia z `czasOdpowiedzi` i `zwroty`, dostawy z `miejsce`.
 * 3 — ustawienia z `tresci` (zakładka „Treści sklepu”).
 */
const WERSJA_DANYCH = '3'

const zCache = <A extends unknown[], W>(klucz: string, fn: (...args: A) => Promise<W>) =>
  unstable_cache(fn, ['sklep', WERSJA_DANYCH, klucz], { tags: [ZNACZNIK_SKLEPU] })

const ustawieniaZCache = zCache('ustawienia', async () => zapytajUstawienia(await payloadSklepu()))
const kategorieZCache = zCache('kategorie', async () => zapytajKategorie(await payloadSklepu()))
const produktyZCache = zCache('produkty', async (filtry: FiltryProduktow) =>
  zapytajProdukty(await payloadSklepu(), filtry),
)
const produktZCache = zCache('produkt', async (slug: string) =>
  zapytajProdukt(await payloadSklepu(), slug),
)
const dostawyZCache = zCache('dostawy', async () => zapytajDostawy(await payloadSklepu()))
const pytaniaZCache = zCache('pytania', async () => zapytajPytania(await payloadSklepu()))

/**
 * Ustawienia sklepu: nazwa, logo, motyw, akcent i kolor tekstu na nim, kontakt (e-mail, telefon),
 * dane sprzedawcy, czas realizacji, próg darmowej dostawy.
 */
export function pobierzUstawienia(): Promise<Ustawienia> {
  return ustawieniaZCache()
}

/** Kategorie w kolejności z panelu. */
export function pobierzKategorie(): Promise<Kategoria[]> {
  return kategorieZCache()
}

/** Opublikowane produkty z opcjonalnym filtrem kategorii (slug), materiału, frazą i sortowaniem. */
export function pobierzProdukty(filtry: FiltryProduktow = {}): Promise<ProduktSkrot[]> {
  // Stała kolejność kluczy, żeby ten sam filtr trafiał w ten sam wpis cache.
  const znormalizowane: FiltryProduktow = {
    kategoria: filtry.kategoria || undefined,
    material: filtry.material || undefined,
    sortuj: filtry.sortuj || undefined,
    szukaj: filtry.szukaj?.trim() || undefined,
  }
  return produktyZCache(znormalizowane)
}

/** Pełny produkt po slugu (warianty, kolory z hex, rozmiary, zdjęcia, model 3D) albo null. */
export function pobierzProdukt(slug: string): Promise<Produkt | null> {
  return produktZCache(slug)
}

/** Metody dostawy i próg darmowej dostawy. */
export function pobierzDostawy(): Promise<Dostawy> {
  return dostawyZCache()
}

/** Pytania i odpowiedzi w kolejności z panelu. */
export function pobierzPytania(): Promise<Pytanie[]> {
  return pytaniaZCache()
}
