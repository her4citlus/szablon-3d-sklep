/**
 * Interfejs dostawcy płatności (docs/PLATNOSCI.md, „Interfejs dostawcy”).
 * Nowego dostawcę dopisuje się według docs/DOSTAWCY-PLATNOSCI.md.
 */
import type { Payload } from 'payload'

import type { IdDostawcy } from '@/lib/zamowienie/statusy'
import type { IdDokumentu, InstrukcjaPrzelewu } from '@/lib/zamowienie/typy'

/** Dane zamówienia przekazywane dostawcy. Kwoty policzone na serwerze, w groszach. */
export interface ZamowienieDoZaplaty {
  id: IdDokumentu
  numer: string
  kwotaGrosze: number
  /** Kod ISO 4217 wielkimi literami, np. "PLN". */
  waluta: string
  email: string
  pozycje: { nazwa: string; ilosc: number; cenaJednostkowaGrosze: number }[]
  dostawa: { nazwa: string; cenaGrosze: number }
  /** Pełny adres strony potwierdzenia z tokenem (powrót po udanej płatności). */
  adresPowrotu: string
  /** Pełny adres powrotu po anulowaniu płatności u dostawcy. */
  adresAnulowania: string
  /** Adres główny sklepu, np. "https://sklep.pl" (bez ukośnika na końcu). */
  adresSklepu: string
  /**
   * Klucz idempotencji próby zamówienia (z przeglądarki, unikalny). Dostawca może go użyć w swoim
   * kluczu idempotencji — samo id zamówienia powtarza się po wyczyszczeniu bazy albo odtworzeniu kopii.
   */
  kluczIdempotencji?: string | null
}

export type WynikRozpoczecia =
  | { rodzaj: 'przekierowanie'; adres: string; idPlatnosci: string }
  | { rodzaj: 'formularz'; sekretKlienta: string; idPlatnosci: string }
  | { rodzaj: 'instrukcja'; tresc: InstrukcjaPrzelewu }

/**
 * Zdarzenie z webhooka po weryfikacji podpisu.
 * `kwotaGrosze` i `waluta` pochodzą od dostawcy — serwer porównuje je z zapisaną transakcją.
 */
export type ZdarzeniePlatnosci =
  | {
      rodzaj: 'oplacona' | 'nieudana' | 'wygasla'
      idPlatnosci: string
      kwotaGrosze: number | null
      waluta: string | null
      /** Identyfikator zdarzenia u dostawcy (do logów). */
      idZdarzenia: string
      /**
       * Id zamówienia odesłane przez dostawcę z pola, które ustawia tylko sklep (w Stripe
       * `metadata.zamowienieId`; NIE `client_reference_id`, które w Payment Linku ustawia kupujący).
       * Służy tylko do odnalezienia transakcji, której identyfikatora płatności nie udało się zapisać;
       * kwota i waluta są i tak porównywane z transakcją.
       */
      idZamowienia?: string | null
      /**
       * Płatność bez śladu zamówienia sklepu (np. Payment Link albo inna integracja na tym samym
       * koncie dostawcy). Nieznana płatność z tym znacznikiem dostaje 200, żeby dostawca nie
       * ponawiał jej przez kilka dni; bez znacznika — 404.
       */
      obca?: boolean
    }
  | ZdarzenieDoWyjasnienia
  | { rodzaj: 'inne'; idZdarzenia: string; typ: string }

/**
 * Zwrot, nieudany zwrot albo spór o płatność już przyjętą. NIE zmienia stanu zamówienia — sklep
 * ustawia znacznik „płatność do sprawdzenia” i ostrzega sprzedawcę (`src/platnosci/sprawyPoPlatnosci.ts`).
 */
export interface ZdarzenieDoWyjasnienia {
  rodzaj: 'do-wyjasnienia'
  powod: 'zwrot' | 'zwrot-nieudany' | 'spor'
  idZdarzenia: string
  /** Identyfikator płatności w sklepie (jak w transakcji); `null`, gdy nie da się go ustalić. */
  idPlatnosci: string | null
  idZamowienia?: string | null
  kwotaGrosze: number | null
  waluta: string | null
  /** Zdania dla sprzedawcy (przyczyna, termin na odpowiedź) — bez danych klienta. */
  szczegoly: string[]
}

/**
 * Wynik zamknięcia otwartej płatności u dostawcy: `zamknieta` — klient już nie zapłaci;
 * `nie-otwarta` — płatność była już zamknięta (opłacona, wygasła), nic nie zmieniono.
 */
export type WynikZamkniecia = 'zamknieta' | 'nie-otwarta'

export interface KontekstDostawcy {
  payload: Payload
}

/**
 * Webhook z nagłówkiem podpisu, którego nie da się zweryfikować (zły sekret, za stary znacznik
 * czasu, zmienione ciało). Rzuca go `zweryfikujWebhook` zamiast zwracać `null`, żeby obsługa mogła
 * zalogować przyczynę i ostrzec sprzedawcę. `przyczyna` — krótki opis bez treści żądania i sekretów.
 */
export class OdrzuconyWebhook extends Error {
  readonly przyczyna: string
  /** `podpis` — podpis się nie zgadza; `format` — podpis poprawny, ale treść w innym formacie. */
  readonly rodzaj: 'podpis' | 'format'
  constructor(przyczyna: string, rodzaj: 'podpis' | 'format' = 'podpis') {
    super(`Webhook odrzucony: ${przyczyna}`)
    this.name = 'OdrzuconyWebhook'
    this.przyczyna = przyczyna
    this.rodzaj = rodzaj
  }
}

/**
 * Stan płatności odczytany u dostawcy (porządki zamówień czekających za długo). `oplacona` NIE
 * opłaca zamówienia — sklep tylko oznacza je do wyjaśnienia; opłaca wyłącznie webhook albo sprzedawca.
 */
export type StanPlatnosciUDostawcy = 'oplacona' | 'wygasla' | 'otwarta'

export interface DostawcaPlatnosci {
  id: IdDostawcy
  /** Tekst dla klienta. */
  nazwa: string
  /** Krótki opis dla klienta w formularzu zamówienia. */
  opis: string
  /** Klucze obecne w `.env` (i środowisko pozwala na użycie dostawcy). */
  czySkonfigurowany(): boolean
  /**
   * Czy sprzedawca uzupełnił w panelu to, czego klient potrzebuje do zapłaty (np. rachunek przy
   * przelewie). Brak metody = gotowy. Sprawdzane przy liście dla formularza i przy składaniu zamówienia.
   */
  czyGotowy?(kontekst: KontekstDostawcy): Promise<boolean>
  rozpocznij(z: ZamowienieDoZaplaty, kontekst: KontekstDostawcy): Promise<WynikRozpoczecia>
  /**
   * Weryfikuje podpis surowego ciała webhooka. Zwraca `null`, gdy podpis jest nieprawidłowy
   * albo zdarzenie nie da się odczytać. Dostawca bez webhooka (np. przelew) nie ma tej metody.
   */
  zweryfikujWebhook?(surowe: string, naglowki: Headers): Promise<ZdarzeniePlatnosci | null>
  /**
   * Odczytuje stan płatności u dostawcy po jej identyfikatorze (zapytanie z kluczem tajnym sklepu).
   * Opcjonalne — bez niej porządki nie anulują zamówienia, tylko oznaczają je do wyjaśnienia.
   */
  sprawdzPlatnosc?(idPlatnosci: string): Promise<StanPlatnosciUDostawcy>
  /**
   * Zamyka otwartą płatność u dostawcy (np. wygasza sesję Stripe Checkout), żeby klient nie zapłacił
   * za zamówienie anulowane albo opłacone ręcznie. Opcjonalne; błąd sieci rzuca.
   */
  zamknijPlatnosc?(idPlatnosci: string): Promise<WynikZamkniecia>
}
