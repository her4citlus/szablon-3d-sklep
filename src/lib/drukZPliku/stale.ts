/**
 * Stałe formularza „Druk z Twojego pliku” wspólne dla witryny (komponent kliencki), endpointu
 * i panelu. Plik bez importów serwerowych.
 */

/** Największy przyjmowany plik modelu (STL albo 3MF). */
export const MAKS_PLIK_BAJTY = 20 * 1024 * 1024
/** Zapas na pola tekstowe i narzut multipart ponad sam plik. */
export const ZAPAS_NA_POLA_BAJTY = 64 * 1024
/** Największy dopuszczalny Content-Length całego żądania z formularza. */
export const MAKS_ZADANIE_BAJTY = MAKS_PLIK_BAJTY + ZAPAS_NA_POLA_BAJTY
/**
 * Górna granica zajętości katalogu `dane/zapytania-o-druk` (2 GB). Przy limicie 30 zapytań na dobę
 * po 20 MB i 90 dniach przechowywania katalog mógłby urosnąć do ~54 GB i zapchać dysk serwera
 * razem z bazą. Powyżej granicy formularz odmawia z czytelnym komunikatem, a sprzedawca dostaje
 * jedno ostrzeżenie na dobę. Miejsce zwalniają porządki albo usunięcie zapytań w panelu.
 */
export const MAKS_KATALOG_BAJTY = 2 * 1024 * 1024 * 1024
/**
 * Porządki usuwają z katalogu pliki bez zapytania w bazie (np. po przerwanym zapisie albo odtworzeniu
 * starszej kopii bazy) dopiero po tym czasie — świeży plik może czekać na zapis zapytania.
 */
export const MIN_WIEK_OSIEROCONEGO_PLIKU_MS = 60 * 60 * 1000

export const ROZSZERZENIA_MODELU = ['stl', '3mf'] as const
export type RodzajModelu = (typeof ROZSZERZENIA_MODELU)[number]

export const MIN_SZTUK = 1
export const MAKS_SZTUK = 50
export const MAKS_UWAG = 500
export const MAKS_IMIE = 80
export const MAKS_EMAIL = 254

/** Wartość listy kolorów „nie wiem — doradźcie”. */
export const KOLOR_DOWOLNY = 'dowolny'

/** Adres endpointu formularza (Payload, `src/lib/drukZPliku/endpoint.ts`). */
export const ADRES_ENDPOINTU = '/api/druk-z-pliku'

/** Nazwy pól formularza (multipart). `strona` to ukryte pole-pułapka na boty. */
export const POLA_FORMULARZA = {
  plik: 'plik',
  kolor: 'kolor',
  ilosc: 'ilosc',
  uwagi: 'uwagi',
  imie: 'imie',
  email: 'email',
  zgoda: 'zgoda',
  pulapka: 'strona',
} as const

export const STANY_ZAPYTANIA = ['nowe', 'wycenione', 'odrzucone', 'zamkniete'] as const
export type StanZapytania = (typeof STANY_ZAPYTANIA)[number]

export const ETYKIETY_STANU_ZAPYTANIA: Record<StanZapytania, string> = {
  nowe: 'Nowe',
  wycenione: 'Wycenione',
  odrzucone: 'Odrzucone',
  zamkniete: 'Zamknięte',
}

/** Porządki: po ilu dniach od ostatniej zmiany stanu znika zapytanie razem z plikiem. */
export const DNI_PRZECHOWANIA_ZAMKNIETYCH = 30
export const DNI_PRZECHOWANIA_BEZ_ODPOWIEDZI = 90

export const megabajty = (bajty: number): string =>
  `${(bajty / 1024 / 1024).toLocaleString('pl-PL', { maximumFractionDigits: 1 })} MB`

/** Rozmiar pliku do pokazania: małe pliki w KB (zamiast „0 MB”). */
export const rozmiarPliku = (bajty: number): string =>
  bajty < 1024 * 1024
    ? `${Math.max(1, Math.round(bajty / 1024)).toLocaleString('pl-PL')} KB`
    : megabajty(bajty)
