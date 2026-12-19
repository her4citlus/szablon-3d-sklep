/**
 * Dane przesyłki (przewoźnik, numer): jedna reguła dla przycisku „Wysłane” w panelu
 * (`./przejscie.ts`) i dla pól kolekcji zamówień (`validate`), żeby zapis REST nie ominął wzoru.
 * Plik bez importów serwerowych — konfiguracja kolekcji ładuje go także w przeglądarce panelu.
 */
export const MAKS_DLUGOSC_PRZESYLKI = 60
/** Litery, cyfry, spacje i kilka znaków spotykanych w numerach przesyłek; bez znaków sterujących. */
export const WZOR_PRZESYLKI = /^[\p{L}\p{N} ._\-/()]*$/u

/**
 * Numer przesyłki: litery, cyfry i myślniki (spacje wolno, np. „6200 1234 5678”, ale się nie
 * liczą), co najmniej `MIN_ZNAKOW_NUMERU` znaków. Krótszy wpis („abc”) to pomyłka, a nie numer —
 * klient dostałby go w e-mailu jako numer do śledzenia paczki.
 */
export const WZOR_NUMERU_PRZESYLKI = /^[\p{L}\p{N}\- ]*$/u
export const MIN_ZNAKOW_NUMERU = 6

export interface DanePrzesylki {
  przewoznik: string | null
  numer: string | null
}

type WynikPola = string | null | { blad: string }

function polePrzesylki(wartosc: unknown, nazwa: string): WynikPola {
  if (wartosc == null || wartosc === '') return null
  if (typeof wartosc !== 'string') return { blad: `${nazwa}: wpisz tekst.` }
  const tekst = wartosc.trim()
  if (!tekst) return null
  if (tekst.length > MAKS_DLUGOSC_PRZESYLKI) {
    return { blad: `${nazwa}: najwyżej ${MAKS_DLUGOSC_PRZESYLKI} znaków.` }
  }
  if (!WZOR_PRZESYLKI.test(tekst)) {
    return { blad: `${nazwa}: dozwolone są litery, cyfry, spacje i znaki . _ - / ( ).` }
  }
  return tekst
}

function numerPrzesylki(wartosc: unknown): WynikPola {
  const tekst = polePrzesylki(wartosc, 'Numer przesyłki')
  if (tekst === null || typeof tekst === 'object') return tekst
  const znaki = tekst.replace(/ /g, '')
  if (!WZOR_NUMERU_PRZESYLKI.test(tekst) || znaki.length < MIN_ZNAKOW_NUMERU) {
    return {
      blad: `Numer przesyłki: co najmniej ${MIN_ZNAKOW_NUMERU} liter, cyfr lub myślników (bez innych znaków). Przepisz go z etykiety albo zostaw pole puste.`,
    }
  }
  return tekst
}

/** Sprawdza dane przesyłki z formularza; zwraca oczyszczone pola albo komunikat błędu. */
export function sprawdzPrzesylke(dane: {
  przewoznik?: unknown
  numer?: unknown
}): DanePrzesylki | { blad: string } {
  const przewoznik = polePrzesylki(dane.przewoznik, 'Przewoźnik')
  if (przewoznik && typeof przewoznik === 'object') return przewoznik
  const numer = numerPrzesylki(dane.numer)
  if (numer && typeof numer === 'object') return numer
  return { przewoznik, numer }
}

/**
 * `validate` pola tekstowego przesyłki: `true` albo komunikat dla panelu i REST. Wartość równa
 * zapisanej przechodzi: formularz panelu odsyła wszystkie pola, więc stara wartość sprzed tej
 * reguły blokowałaby np. zapis notatki. Sprawdzana jest tylko nowa lub zmieniona wartość.
 */
export const walidujPolePrzesylki =
  (nazwa: string) =>
  (wartosc: unknown, opcje?: { previousValue?: unknown }): true | string => {
    if (opcje?.previousValue != null && wartosc === opcje.previousValue) return true
    const wynik = polePrzesylki(wartosc, nazwa)
    return wynik !== null && typeof wynik === 'object' ? wynik.blad : true
  }

/** `validate` pola numeru przesyłki — ta sama reguła co przycisk „Wysłane” (`sprawdzPrzesylke`). */
export function walidujNumerPrzesylki(
  wartosc: unknown,
  opcje?: { previousValue?: unknown },
): true | string {
  if (opcje?.previousValue != null && wartosc === opcje.previousValue) return true
  const wynik = numerPrzesylki(wartosc)
  return wynik !== null && typeof wynik === 'object' ? wynik.blad : true
}
