/**
 * Odczyt błędów z odpowiedzi REST API Payload.
 *
 * Kształt: `{ errors: [{ message, data: { errors: [{ path, message }] } }] }` dla błędów pól
 * (np. `password`, `obecneHaslo`, `email`) albo `{ errors: [{ message, data: { ponowZaS } }] }`
 * dla limitu prób (HTTP 429). Czyste funkcje bez importów serwerowych.
 */

export const BRAK_POLACZENIA = 'Nie udało się połączyć ze sklepem. Sprawdź internet i spróbuj ponownie.'

/** Błędy pól (ścieżka → pierwszy komunikat) i komunikat ogólny z odpowiedzi serwera. */
export interface BledySerwera {
  /** Kod HTTP; 0, gdy nie udało się połączyć. */
  status: number
  pola: Record<string, string>
  /** Komunikat ogólny (np. limit prób); `null`, gdy serwer go nie podał albo są błędy pól. */
  komunikat: string | null
  /** Po ilu sekundach wolno spróbować ponownie (tylko limit prób). */
  ponowZaS: number | null
}

const tekst = (wartosc: unknown): string | null =>
  typeof wartosc === 'string' && wartosc.trim() ? wartosc.trim() : null

const tablica = (wartosc: unknown): unknown[] => (Array.isArray(wartosc) ? wartosc : [])

const obiekt = (wartosc: unknown): Record<string, unknown> =>
  typeof wartosc === 'object' && wartosc !== null ? (wartosc as Record<string, unknown>) : {}

/** Rozbiera treść odpowiedzi z błędem; nieznany kształt daje puste wyniki. */
export function bledyZTresci(tresc: unknown, status = 400): BledySerwera {
  const pola: Record<string, string> = {}
  let komunikat: string | null = null
  let ponowZaS: number | null = null

  for (const blad of tablica(obiekt(tresc).errors)) {
    const { message, data } = obiekt(blad)
    const dane = obiekt(data)
    for (const pole of tablica(dane.errors)) {
      const { path, message: opis } = obiekt(pole)
      const sciezka = tekst(path)
      const wiadomosc = tekst(opis)
      if (sciezka && wiadomosc && !(sciezka in pola)) pola[sciezka] = wiadomosc
    }
    komunikat ??= tekst(message)
    if (typeof dane.ponowZaS === 'number' && Number.isFinite(dane.ponowZaS)) ponowZaS = dane.ponowZaS
  }

  // Przy błędach pól ogólny komunikat Payload („Pole jest nieprawidłowe: …”) tylko by powtarzał treść pól.
  return { status, pola, komunikat: Object.keys(pola).length > 0 ? null : komunikat, ponowZaS }
}

/** Błędy z odpowiedzi `fetch` (treść czytana raz); `null` zamiast odpowiedzi = brak połączenia. */
export async function odczytajBledy(odpowiedz: Response | null): Promise<BledySerwera> {
  if (!odpowiedz) return { status: 0, pola: {}, komunikat: BRAK_POLACZENIA, ponowZaS: null }
  const tresc: unknown = await odpowiedz.json().catch(() => null)
  return bledyZTresci(tresc, odpowiedz.status)
}

/** Czytelne zdanie o limicie prób; z czasem oczekiwania, gdy serwer go podał. */
export function zdanieLimitu(ponowZaS: number | null): string {
  if (ponowZaS === null || ponowZaS <= 0) return 'Zbyt wiele prób. Odczekaj chwilę i spróbuj ponownie.'
  const minuty = Math.ceil(ponowZaS / 60)
  return minuty <= 1
    ? 'Zbyt wiele prób. Spróbuj ponownie za minutę.'
    : `Zbyt wiele prób. Spróbuj ponownie za ${minuty} min.`
}

const ZLE_DANE_LOGOWANIA = 'Nie udało się zalogować. Sprawdź e-mail i hasło.'
const AWARIA_LOGOWANIA = 'Nie udało się zalogować z powodu błędu sklepu. Spróbuj ponownie za chwilę.'

/**
 * Zdanie po nieudanym logowaniu. „Sprawdź e-mail i hasło” tylko przy odmowie (4xx); limit prób,
 * brak połączenia i awaria serwera mają własne zdania — inaczej klient zmieniałby dobre hasło.
 */
export function zdanieLogowania(bledy: BledySerwera): string {
  if (bledy.status === 429) return zdanieLimitu(bledy.ponowZaS)
  if (bledy.status === 0) return bledy.komunikat ?? BRAK_POLACZENIA
  if (bledy.status >= 500) return AWARIA_LOGOWANIA
  return ZLE_DANE_LOGOWANIA
}

/**
 * Komunikat ogólny nad formularzem: limit prób, brak połączenia albo `zapasowy`.
 * `null`, gdy wszystkie błędy dotyczą pól, które formularz pokazuje (`znanePola`).
 */
export function komunikatOgolny(
  bledy: BledySerwera,
  znanePola: readonly string[],
  zapasowy: string,
): string | null {
  if (bledy.status === 429) return zdanieLimitu(bledy.ponowZaS)
  if (bledy.status === 0) return bledy.komunikat ?? BRAK_POLACZENIA
  const sciezki = Object.keys(bledy.pola)
  if (sciezki.length > 0 && sciezki.every((s) => znanePola.includes(s))) return null
  return zapasowy
}
