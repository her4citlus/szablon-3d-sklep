/**
 * Kontrakt danych witryny. Warstwa wyglądu używa wyłącznie tych typów i funkcji z `@/lib/sklep`.
 * Typy są celowo proste i niezależne od wewnętrznych typów Payload (`@/payload-types`).
 *
 * Wszystkie ceny są brutto, w groszach (liczby całkowite). Do wyświetlania: `formatujCene(grosze)`.
 */
import type { TresciSklepu } from './tresci'

export type { TresciSklepu } from './tresci'

import type { UstawieniaNapisu } from './napis'

/** Identyfikator dokumentu w bazie (SQLite: liczba). Przekazuj go bez zmian do koszyka (`useCart().addItem`). */
export type IdDokumentu = number | string

export type Motyw = 'jasny' | 'nocny'

export interface Ustawienia {
  nazwa: string
  podpis: string | null
  opis: string | null
  motyw: Motyw
  /** Akcent "#RRGGBB": jeden z pięciu z docs/KIERUNEK.md albo własny kolor sprzedawcy. */
  akcent: string
  /** Kolor tekstu na akcencie ("#17181C" albo "#FFFFFF"), dobrany z kontrastu. */
  naAkcencie: string
  email: string | null
  /** Telefon kontaktowy sklepu albo null. */
  telefon: string | null
  /** Logo sklepu albo null (wtedy pokazuj samą nazwę). */
  logo: Logo | null
  /** Dane sprzedawcy do stopki i regulaminu; null, gdy nie podano nazwy. */
  sprzedawca: Sprzedawca | null
  /** Pełny adres (np. zaproszenie na Discorda) albo null, gdy nie ustawiono. */
  discord: string | null
  instagram: string | null
  /** Czas realizacji zamówienia w dniach roboczych, np. { odDni: 3, doDni: 5 }. */
  czasRealizacji: { odDni: number; doDni: number }
  /** Próg darmowej dostawy w groszach albo null, gdy brak darmowej dostawy. */
  darmowaDostawaOdGroszy: number | null
  /** Np. „zwykle w ciągu jednego dnia roboczego”; null = strona Kontakt pomija tę pozycję. */
  czasOdpowiedzi: string | null
  zwroty: ZasadyZwrotow
  /** Zakładka „Treści sklepu”: druk z pliku, obszar wysyłki, teksty strony głównej (`./tresci`). */
  tresci: TresciSklepu
}

/** Zakładka „Zwroty i dokumenty” w ustawieniach sklepu. */
export interface ZasadyZwrotow {
  /** Dni na odstąpienie od umowy (co najmniej 14). */
  dniNaOdstapienie: number
  /** Kto płaci za odesłanie rzeczy przy odstąpieniu. */
  kosztOdeslania: 'klient' | 'sprzedawca'
  /** Adres do zwrotów; null = adres sprzedawcy (albo brak, gdy i tego nie ma). */
  adres: string | null
  /** Data „obowiązuje od” regulaminu i polityki (ISO) albo null. */
  obowiazujeOd: string | null
}

export interface Logo {
  /** Adres względny serwowany przez Payload, np. "/api/media/file/logo.webp". */
  url: string
  alt: string
  szerokosc: number | null
  wysokosc: number | null
}

export interface Sprzedawca {
  /** Imię i nazwisko albo nazwa firmy. */
  nazwa: string
  /** NIP (10 cyfr, bez myślników) albo null, gdy sprzedawca go nie podał. */
  nip: string | null
  ulica: string | null
  kodPocztowy: string | null
  miasto: string | null
}

export interface Kategoria {
  id: IdDokumentu
  slug: string
  nazwa: string
  opis: string | null
}

export interface Zdjecie {
  /** Adres względny serwowany przez Payload, np. "/api/media/file/wazon-spirala-1.webp". */
  url: string
  alt: string
  szerokosc: number | null
  wysokosc: number | null
  /** Klucz koloru (`KolorFilamentu.id`), jeśli zdjęcie pokazuje konkretny kolor; inaczej null. */
  kolorId: string | null
}

export interface KolorFilamentu {
  /** Stały klucz filamentu, np. "terakota". */
  id: string
  nazwa: string
  /** Kolor w formacie "#RRGGBB". */
  hex: string
  /** Np. "PLA mat"; null, jeśli nie podano. */
  material: string | null
  /**
   * false = sprzedawca oznaczył kolor jako „chwilowo brak”. Pokaż próbkę jako niedostępną
   * i nie pozwalaj dodać wariantu do koszyka; serwer i tak odrzuci takie zamówienie.
   */
  dostepny: boolean
}

export interface Rozmiar {
  /** Klucz opcji rozmiaru, np. "wazon-spirala-l". */
  id: string
  nazwa: string
  doplataGrosze: number
}

export interface Wariant {
  /** Id wariantu — przekazuj jako `variant` do `useCart().addItem`. */
  id: IdDokumentu
  /** Np. "Wazon Spirala — Terakota — 24 cm". */
  nazwa: string
  kolorId: string | null
  rozmiarId: string | null
  /** Cena wariantu = cena bazowa produktu + dopłata rozmiaru. */
  cenaGrosze: number
}

export interface WymiaryMm {
  szerokosc: number | null
  glebokosc: number | null
  wysokosc: number | null
}

/** Produkt w postaci do kafla i listy (katalog, strona główna). */
export interface ProduktSkrot {
  /** Id produktu — przekazuj jako `product` do `useCart().addItem`. */
  id: IdDokumentu
  slug: string
  nazwa: string
  kategoria: { slug: string; nazwa: string } | null
  cenaBazowaGrosze: number
  /** Najniższa cena spośród wariantów (albo cena bazowa, gdy produkt nie ma wariantów). */
  cenaOdGroszy: number
  /** true, gdy warianty mają różne ceny — wtedy przy cenie pokazujemy „od”. */
  maRozneCeny: boolean
  krotkiOpis: string | null
  material: string | null
  wymiaryMm: WymiaryMm
  nowosc: boolean
  /** Zdjęcia w kolejności z galerii; [0] — główne, [1] — do pokazania po najechaniu. */
  zdjecia: Zdjecie[]
  /** Dostępne kolory w kolejności ustalonej w panelu. */
  kolory: KolorFilamentu[]
  /** Data dodania (ISO 8601). */
  dodano: string
}

/** Pełny produkt do strony produktu. */
export interface Produkt extends ProduktSkrot {
  /** Opis jako lista akapitów czystego tekstu (bez HTML). */
  opis: string[]
  wagaG: number | null
  czasDrukuH: number | null
  warstwaMm: number | null
  /** Pusta lista = produkt w jednym rozmiarze. */
  rozmiary: Rozmiar[]
  /** Wszystkie kombinacje kolor × rozmiar dostępne do zakupu. */
  warianty: Wariant[]
  /** Model 3D albo null, gdy produkt go nie ma (wtedy pokazuj tylko zdjęcia). */
  model3d: { url: string; nazwaPliku: string } | null
  /** Zakładka SEO z panelu; `null` w polu = sprzedawca go nie wypełnił. */
  seo: SeoProduktu
  /** Własny napis na wydruku (`@/lib/sklep/napis`); `null` = klient nie może podać napisu. */
  napis: UstawieniaNapisu | null
}

/** Tytuł, opis i obraz dla wyszukiwarek i udostępniania (zakładka SEO produktu). */
export interface SeoProduktu {
  tytul: string | null
  opis: string | null
  obraz: Zdjecie | null
}

export type Sortowanie = 'domyslnie' | 'nowosci' | 'cena-rosnaco' | 'cena-malejaco' | 'nazwa'

export interface FiltryProduktow {
  /** Slug kategorii, np. "na-biurko". */
  kategoria?: string
  /** Materiał dokładnie jak w produkcie, np. "PLA mat". */
  material?: string
  sortuj?: Sortowanie
  /** Fraza szukana w nazwie i krótkim opisie (bez rozróżniania wielkości liter). */
  szukaj?: string
}

export interface Dostawa {
  /** Stały klucz, np. "paczkomat". */
  id: string
  nazwa: string
  cenaGrosze: number
  czas: string
  /** Miejsce odbioru osobistego albo null. */
  miejsce: string | null
  wymagaPunktu: boolean
}

export interface Dostawy {
  metody: Dostawa[]
  /** Próg darmowej dostawy w groszach albo null. */
  darmowaOdGroszy: number | null
}

export interface Pytanie {
  id: IdDokumentu
  pytanie: string
  odpowiedz: string
}
