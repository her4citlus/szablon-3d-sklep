/**
 * Typy kontraktu zamówienia dla witryny. Bez importów serwerowych.
 * Kwoty zawsze w groszach (liczby całkowite); do wyświetlania `formatujCene` z `@/lib/sklep/waluta`.
 */
import type { BledyPol } from './schemat'
import type { IdDostawcy, StatusZamowienia } from './statusy'

export type IdDokumentu = number | string

/** Dane do przelewu tradycyjnego lub BLIK na telefon (dostawca `przelew`). */
export interface InstrukcjaPrzelewu {
  /** Nazwa odbiorcy przelewu; null, gdy sprzedawca nie uzupełnił ustawień. */
  odbiorca: string | null
  /** Numer rachunku w formacie do wyświetlenia (np. "PL 12 3456 ..."); null, gdy brak. */
  numerRachunku: string | null
  /** Tytuł przelewu = numer zamówienia, np. "W-2026-0001". */
  tytul: string
  kwotaGrosze: number
  waluta: string
  /** Numer telefonu do przelewu BLIK; null, gdy sprzedawca go nie podał. */
  telefonBlik: string | null
  /** Dodatkowy tekst sprzedawcy (np. „Wysyłamy po zaksięgowaniu wpłaty”). */
  dopisek: string | null
}

/** Dostawca płatności do pokazania w formularzu (tylko skonfigurowani). */
export interface DostawcaPlatnosciWidok {
  id: IdDostawcy
  nazwa: string
  /** Jedno–dwa zdania dla klienta, np. „Karta, BLIK lub Przelewy24 na stronie Stripe”. */
  opis: string
}

/** Skrót zamówienia zwracany po złożeniu. */
export interface ZlozoneZamowienie {
  id: IdDokumentu
  numer: string
  /** Token dostępu gościa; adres potwierdzenia: `/zamowienie/<id>?token=<token>`. */
  token: string
  /** Gotowy adres względny strony potwierdzenia. */
  adresPotwierdzenia: string
}

/**
 * Wynik `zlozZamowienie()`:
 * - `przekierowanie` — przekieruj przeglądarkę pod `adres` (strona płatności dostawcy);
 * - `instrukcja` — pokaż dane do przelewu (albo przejdź na `zamowienie.adresPotwierdzenia`, która też je pokazuje);
 * - `bledy` — błędy pól formularza (klucze jak ścieżki w `DaneZamowienia`, np. "adres.kodPocztowy");
 * - `blad` — błąd ogólny z komunikatem dla klienta (np. limit prób, koszyk już zamówiony, brak połączenia).
 *
 * Po `bledy` i `blad` wygeneruj NOWY klucz idempotencji przed kolejną próbą. Ten sam klucz
 * wysyłaj tylko przy ponowieniu po zerwanym połączeniu — wtedy serwer zwróci to samo zamówienie.
 */
export type WynikZamowienia =
  | { rodzaj: 'przekierowanie'; zamowienie: ZlozoneZamowienie; adres: string }
  | { rodzaj: 'instrukcja'; zamowienie: ZlozoneZamowienie; instrukcja: InstrukcjaPrzelewu }
  | { rodzaj: 'bledy'; komunikat: string; bledy: BledyPol }
  | { rodzaj: 'blad'; komunikat: string; status: number }

export interface PozycjaZamowieniaWidok {
  /** Nazwa produktu z chwili zakupu. */
  nazwa: string
  kolor: string | null
  rozmiar: string | null
  /** Własny napis do wydruku albo null; dopłata za niego jest już w cenie sztuki. */
  napis: string | null
  ilosc: number
  cenaJednostkowaGrosze: number
  wartoscGrosze: number
}

/** Zamówienie do strony potwierdzenia `/zamowienie/[id]`. */
export interface ZamowienieWidok {
  id: IdDokumentu
  numer: string
  status: StatusZamowienia
  /** Etykieta statusu po polsku, np. „Czeka na płatność”. */
  statusOpis: string
  /** Data złożenia (ISO 8601). */
  utworzono: string
  email: string | null
  pozycje: PozycjaZamowieniaWidok[]
  kwotaPozycjiGrosze: number
  kwotaDostawyGrosze: number
  kwotaRazemGrosze: number
  waluta: string
  dostawa: {
    klucz: string | null
    nazwa: string | null
    cenaGrosze: number
    kodPunktu: string | null
  }
  adres: {
    imie: string | null
    nazwisko: string | null
    firma: string | null
    ulica: string | null
    kodPocztowy: string | null
    miasto: string | null
    telefon: string | null
  }
  platnosc: {
    dostawca: IdDostawcy | null
    nazwaDostawcy: string | null
    oplacone: boolean
    /** Kiedy potwierdzono płatność (ISO 8601) albo null. */
    potwierdzonoO: string | null
  }
  /** Dane do przelewu — tylko dla dostawcy `przelew`, dopóki zamówienie czeka na płatność. */
  instrukcjaPrzelewu: InstrukcjaPrzelewu | null
  uwagi: string | null
  /** Kod na darmową dostawę użyty w zamówieniu i kwota, o którą zmalał koszt dostawy. */
  kodRabatowy: { kod: string; ulgaGrosze: number } | null
  /** Koszyk, z którego powstało zamówienie (strona anulowanego sprawdza, czy rzeczy do niego wróciły). */
  koszykId: IdDokumentu | null
  /** Dane przesyłki po wysłaniu (z odnośnikiem do śledzenia, gdy przewoźnik jest znany) albo null. */
  przesylka: {
    przewoznik: string | null
    numer: string | null
    adresSledzenia: string | null
  } | null
}
