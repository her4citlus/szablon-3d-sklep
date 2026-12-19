/**
 * Wywołanie `POST /api/zamowienie` z przeglądarki. Bez importów serwerowych.
 *
 * Użycie w formularzu:
 * ```ts
 * const klucz = useRef(nowyKluczIdempotencji())
 * const wynik = await zlozZamowienie(dane, klucz.current)
 * if (wynik.rodzaj === 'przekierowanie') window.location.assign(wynik.adres)
 * else if (wynik.rodzaj === 'instrukcja') router.push(wynik.zamowienie.adresPotwierdzenia)
 * else { klucz.current = nowyKluczIdempotencji(); pokaz(wynik) }
 * ```
 */
import { NAGLOWEK_IDEMPOTENCJI, WZOR_KLUCZA_IDEMPOTENCJI, type DaneZamowienia } from './schemat'
import type { WynikZamowienia } from './typy'

const ADRES_ZAMOWIENIA = '/api/zamowienie'

const BRAK_POLACZENIA = 'Nie udało się połączyć ze sklepem. Sprawdź internet i spróbuj ponownie.'
const BRAK_ODPOWIEDZI =
  'Sklep nie odpowiedział na czas. Spróbuj ponownie za chwilę — ponowna próba z tymi samymi danymi nie złoży drugiego zamówienia.'
const NIEOCZEKIWANY = 'Coś poszło nie tak po stronie sklepu. Spróbuj ponownie za chwilę.'
const BRAK_ODPOWIEDZI_PLATNOSCI = 'Sklep nie odpowiedział na czas. Spróbuj ponownie za chwilę.'

/** Tyle czekamy na odpowiedź serwera; potem próba kończy się błędem z zachowanym kluczem. */
const CZAS_ODPOWIEDZI_MS = 30_000

/** 64 znaki dozwolone w kluczu (`WZOR_KLUCZA_IDEMPOTENCJI`): bajt & 63 wybiera znak bez przechyłu. */
const ZNAKI_KLUCZA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-'
/** Długość klucza zapasowego: 32 znaki × 6 bitów = 192 bity losowości (wzór serwera: 16–100). */
const DLUGOSC_KLUCZA = 32

/**
 * Nowy losowy klucz idempotencji (jeden na jedną próbę złożenia zamówienia).
 * `crypto.randomUUID` istnieje tylko w bezpiecznym kontekście (https albo localhost); telefon
 * otwierający sklep po `http://192.168.…` ma tylko `crypto.getRandomValues`.
 */
export function nowyKluczIdempotencji(): string {
  const losowanie = globalThis.crypto
  if (typeof losowanie.randomUUID === 'function') return losowanie.randomUUID()
  const bajty = losowanie.getRandomValues(new Uint8Array(DLUGOSC_KLUCZA))
  return Array.from(bajty, (bajt) => ZNAKI_KLUCZA[bajt & 63]).join('')
}

const jestObiektem = (wartosc: unknown): wartosc is Record<string, unknown> =>
  typeof wartosc === 'object' && wartosc !== null && !Array.isArray(wartosc)

const jestTekstem = (wartosc: unknown): wartosc is string => typeof wartosc === 'string'

/** Sprawdza nie tylko `rodzaj`, ale i pola, których formularz używa dla danego rodzaju. */
function czyWynik(wartosc: unknown): wartosc is WynikZamowienia {
  if (!jestObiektem(wartosc)) return false
  switch (wartosc.rodzaj) {
    case 'przekierowanie':
      return jestTekstem(wartosc.adres) && jestObiektem(wartosc.zamowienie)
    case 'instrukcja':
      return jestObiektem(wartosc.zamowienie) && jestObiektem(wartosc.instrukcja)
    case 'bledy':
      return (
        jestTekstem(wartosc.komunikat) &&
        jestObiektem(wartosc.bledy) &&
        Object.values(wartosc.bledy).every(jestTekstem)
      )
    case 'blad':
      return jestTekstem(wartosc.komunikat) && typeof wartosc.status === 'number'
    default:
      return false
  }
}

/** Sygnał przerwania: limit czasu połączony z sygnałem wywołującego, jeśli go podał. */
function sygnalPrzerwania(czasMs: number, zewnetrzny?: AbortSignal): AbortSignal {
  const limit = AbortSignal.timeout(czasMs)
  if (!zewnetrzny) return limit
  return typeof AbortSignal.any === 'function' ? AbortSignal.any([zewnetrzny, limit]) : zewnetrzny
}

const czyPrzerwano = (blad: unknown): boolean =>
  blad instanceof DOMException && (blad.name === 'TimeoutError' || blad.name === 'AbortError')

/**
 * Składa zamówienie. Nie rzuca wyjątków: każdy problem wraca jako `{ rodzaj: 'blad' | 'bledy' }`.
 * Brak odpowiedzi (zerwane połączenie, limit czasu) ma `status: 0` — formularz zostawia wtedy klucz,
 * bo nie wiadomo, czy zamówienie powstało.
 * Zalogowany klient jest rozpoznawany po ciasteczku sesji (wysyłane automatycznie, ten sam adres).
 */
export async function zlozZamowienie(
  dane: DaneZamowienia,
  kluczIdempotencji: string,
  opcje: { adres?: string; signal?: AbortSignal; czasMs?: number } = {},
): Promise<WynikZamowienia> {
  if (!WZOR_KLUCZA_IDEMPOTENCJI.test(kluczIdempotencji)) {
    return { rodzaj: 'blad', komunikat: NIEOCZEKIWANY, status: 0 }
  }

  let odpowiedz: Response
  try {
    odpowiedz = await fetch(opcje.adres ?? ADRES_ZAMOWIENIA, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        [NAGLOWEK_IDEMPOTENCJI]: kluczIdempotencji,
      },
      body: JSON.stringify(dane),
      signal: sygnalPrzerwania(opcje.czasMs ?? CZAS_ODPOWIEDZI_MS, opcje.signal),
    })
  } catch (blad) {
    const komunikat = czyPrzerwano(blad) ? BRAK_ODPOWIEDZI : BRAK_POLACZENIA
    return { rodzaj: 'blad', komunikat, status: 0 }
  }

  let tresc: unknown = null
  try {
    tresc = await odpowiedz.json()
  } catch (blad) {
    // Treść urwana limitem czasu: nie wiadomo, co odpowiedział serwer — jak brak odpowiedzi.
    if (czyPrzerwano(blad)) return { rodzaj: 'blad', komunikat: BRAK_ODPOWIEDZI, status: 0 }
    // Odpowiedź bez JSON (np. strona błędu serwera pośredniczącego) — obsłużone niżej.
  }

  if (czyWynik(tresc)) return tresc
  return { rodzaj: 'blad', komunikat: NIEOCZEKIWANY, status: odpowiedz.status }
}

/**
 * „Zapłać teraz”: `POST /api/zamowienie/<id>/platnosc` z tokenem z adresu strony zamówienia.
 * Wynik `przekierowanie` (adres tej samej sesji płatności) albo `blad`; nie rzuca wyjątków.
 */
export async function zaplacPonownie(
  id: string | number,
  token: string | null,
  opcje: { signal?: AbortSignal; czasMs?: number } = {},
): Promise<WynikZamowienia> {
  let odpowiedz: Response
  try {
    odpowiedz = await fetch(`${ADRES_ZAMOWIENIA}/${encodeURIComponent(String(id))}/platnosc`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(token ? { token } : {}),
      signal: sygnalPrzerwania(opcje.czasMs ?? CZAS_ODPOWIEDZI_MS, opcje.signal),
    })
  } catch (blad) {
    const komunikat = czyPrzerwano(blad) ? BRAK_ODPOWIEDZI_PLATNOSCI : BRAK_POLACZENIA
    return { rodzaj: 'blad', komunikat, status: 0 }
  }
  let tresc: unknown = null
  try {
    tresc = await odpowiedz.json()
  } catch {
    // Odpowiedź bez JSON — obsłużone niżej.
  }
  if (czyWynik(tresc) && (tresc.rodzaj === 'przekierowanie' || tresc.rodzaj === 'blad')) return tresc
  return { rodzaj: 'blad', komunikat: NIEOCZEKIWANY, status: odpowiedz.status }
}
