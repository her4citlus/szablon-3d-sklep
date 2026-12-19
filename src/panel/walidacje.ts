/**
 * Walidacje pól ustawień sklepu. Czyste funkcje bez importów serwerowych — używa ich konfiguracja
 * Payload (serwer) i pole akcentu w panelu (przeglądarka). Kontrast akcentu: `@/lib/sklep/kontrast`.
 *
 * Funkcje `waliduj*` mają kształt walidatora pola Payload: `true` albo komunikat po polsku.
 * Puste pole jest poprawne (wszystkie te dane są opcjonalne); wymagalność pilnuje lista kontrolna.
 */

import {
  MIN_KONTRAST,
  MIN_KONTRAST_TLA,
  ocenAkcent,
  type AkcentNaTle,
  type MotywSklepu,
} from '@/lib/sklep/kontrast'
import { WZOR_HEX } from '@/lib/sklep/stale'

type Wartosc = string | null | undefined
type Wynik = true | string

const tylkoCyfry = (tekst: string): string => tekst.replace(/[\s-]/g, '')

const WAGI_NIP = [6, 5, 7, 2, 3, 4, 5, 6, 7] as const

/** NIP: 10 cyfr (dopuszczalne spacje, myślniki i przedrostek „PL”), ostatnia to cyfra kontrolna. */
export function czyPoprawnyNip(wartosc: string): boolean {
  const cyfry = tylkoCyfry(wartosc).replace(/^PL/i, '')
  // Same zera mają poprawną sumę kontrolną, ale takiego NIP-u nie ma.
  if (!/^\d{10}$/.test(cyfry) || /^0+$/.test(cyfry)) return false
  const suma = WAGI_NIP.reduce((s, waga, i) => s + waga * Number(cyfry[i]), 0)
  const kontrolna = suma % 11
  return kontrolna !== 10 && kontrolna === Number(cyfry[9])
}

export function walidujNip(wartosc: Wartosc): Wynik {
  if (!wartosc?.trim()) return true
  return czyPoprawnyNip(wartosc)
    ? true
    : 'Ten NIP jest nieprawidłowy. Sprawdź, czy ma 10 cyfr i czy żadna nie została przestawiona.'
}

/**
 * Polski numer rachunku (NRB): 26 cyfr, opcjonalnie z „PL” na początku. Sprawdzana jest suma
 * kontrolna IBAN (mod 97), więc literówka w jednej cyfrze nie przejdzie.
 */
export function czyPoprawnyRachunek(wartosc: string): boolean {
  const cyfry = tylkoCyfry(wartosc).replace(/^PL/i, '')
  if (!/^\d{26}$/.test(cyfry)) return false
  // IBAN: numer bez cyfr kontrolnych + kod kraju zamieniony na liczby (P=25, L=21) + cyfry kontrolne.
  const przestawiony = `${cyfry.slice(2)}2521${cyfry.slice(0, 2)}`
  return BigInt(przestawiony) % 97n === 1n
}

export function walidujRachunek(wartosc: Wartosc): Wynik {
  if (!wartosc?.trim()) return true
  const cyfry = tylkoCyfry(wartosc).replace(/^PL/i, '')
  if (!/^\d{26}$/.test(cyfry)) {
    return 'Numer rachunku ma 26 cyfr (można dopisać „PL” na początku). Teraz jest ich za mało albo za dużo.'
  }
  return czyPoprawnyRachunek(wartosc)
    ? true
    : 'Ten numer rachunku ma błąd — nie zgadza się suma kontrolna. Przepisz go jeszcze raz z banku.'
}

/** Polski numer telefonu: 9 cyfr, opcjonalnie z +48 lub 0048; spacje i myślniki są pomijane. */
export function czyPoprawnyTelefon(wartosc: string): boolean {
  const zwarty = tylkoCyfry(wartosc)
  return /^(\+48|0048)?[1-9]\d{8}$/.test(zwarty)
}

export function walidujTelefon(wartosc: Wartosc): Wynik {
  if (!wartosc?.trim()) return true
  return czyPoprawnyTelefon(wartosc)
    ? true
    : 'Podaj numer telefonu: 9 cyfr, można z +48 na początku.'
}

/** Kod pocztowy w formacie 00-000. */
export function walidujKodPocztowy(wartosc: Wartosc): Wynik {
  if (!wartosc?.trim()) return true
  return /^\d{2}-\d{3}$/.test(wartosc.trim()) ? true : 'Podaj kod pocztowy w formacie 00-000.'
}

export function walidujKolor(wartosc: Wartosc): Wynik {
  if (!wartosc?.trim()) return 'Wybierz kolor akcentu.'
  return WZOR_HEX.test(wartosc.trim()) ? true : 'Podaj kolor w formacie #RRGGBB, np. #FF5B24.'
}

const liczbaPl = (wartosc: number): string => wartosc.toFixed(2).replace('.', ',')

/**
 * Kolor akcentu: format jak `walidujKolor` i czytelny tekst na przyciskach — lepszy z kolorów tekstu
 * (tusz albo biel) musi mieć kontrast co najmniej `MIN_KONTRAST` (WCAG AA). Własny kolor (spoza
 * gotowej piątki) musi też mieć co najmniej `MIN_KONTRAST_TLA` do tła strony w obu motywach
 * (`ocenAkcent`). Pole w panelu pokazuje ten sam wynik na bieżąco (`PoleAkcentu`); zapis słabszego
 * koloru jest odrzucany.
 */
export function walidujAkcent(wartosc: Wartosc): Wynik {
  const format = walidujKolor(wartosc)
  if (format !== true) return format
  const ocena = ocenAkcent((wartosc ?? '').trim())
  if (!ocena.tekst.wystarczajacy) {
    const minimum = String(MIN_KONTRAST).replace('.', ',')
    return `Kontrast tekstu na tym kolorze to ${liczbaPl(ocena.tekst.kontrast)}:1, a wymagane jest co najmniej ${minimum}:1. Napisy na przyciskach byłyby słabo czytelne — wybierz jaśniejszy albo ciemniejszy odcień.`
  }
  if (ocena.slabeTla.length === 0) return true
  return komunikatTla(ocena.slabeTla)
}

const NA_TLE: Record<MotywSklepu, string> = { jasny: 'jasnym', nocny: 'nocnym' }

/** Komunikat o kolorze zlewającym się z tłem — ten sam w walidacji i w podglądzie pola. */
export function komunikatTla(slabe: readonly AkcentNaTle[]): string {
  const wyniki = slabe
    .map((t) => `na ${NA_TLE[t.motyw]} tle ${liczbaPl(t.kontrast)}:1`)
    .join(', a ')
  return `Ten kolor zlewa się z tłem sklepu: kontrast ${wyniki}, a potrzeba co najmniej ${MIN_KONTRAST_TLA}:1. Przycisk i licznik koszyka byłyby słabo widoczne. Klient może przełączyć motyw jasny i nocny, więc kolor musi odcinać się od obu teł — wybierz gotowy kolor albo wyraźniejszy odcień.`
}
