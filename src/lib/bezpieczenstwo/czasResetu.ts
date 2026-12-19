/**
 * Wyrównanie czasu odpowiedzi `POST /api/users/forgot-password`. Payload czeka na wysyłkę e-maila
 * tylko wtedy, gdy konto istnieje (i nie prosiło o reset w ostatnich 15 s) — po czasie odpowiedzi
 * dało się sprawdzić, czy adres ma konto. Bez przepisywania operacji Payload: mierzymy, ile trwa
 * prawdziwa prośba z wysyłką (średnia krocząca w pamięci procesu), a prośba bez wysyłki czeka tyle
 * samo, z losowym rozrzutem ±30%. Haki: `src/collections/Users/hooks/wyrownanieCzasuResetu.ts`.
 *
 * Wyrównanie jest przybliżone (wysyłka SMTP ma rozrzut, do pierwszego pomiaru obowiązuje wartość
 * domyślna) — ogranicza zgadywanie razem z limitem prób resetu z jednego adresu IP.
 */
import { randomInt } from 'node:crypto'

export const DOMYSLNY_CZAS_WYSYLKI_MS = 500
/** Losowy rozrzut czekania wokół średniej (±30%). */
export const ROZRZUT_CZEKANIA = 0.3
export const MAKS_CZAS_WYROWNANIA_MS = 5_000
/** Waga nowego pomiaru w średniej kroczącej. */
const WAGA_POMIARU = 0.2

let srednia: number | null = null

export function zapiszCzasWysylkiResetu(ms: number): void {
  if (!Number.isFinite(ms) || ms < 0) return
  const pomiar = Math.min(ms, MAKS_CZAS_WYROWNANIA_MS)
  srednia = srednia === null ? pomiar : srednia + WAGA_POMIARU * (pomiar - srednia)
}

export function czasDoWyrownania(): number {
  return Math.round(srednia ?? DOMYSLNY_CZAS_WYSYLKI_MS)
}

/** Dla testów. */
export function wyzerujPomiarResetu(): void {
  srednia = null
}

/**
 * Czas czekania przy prośbie bez wysyłki: średnia ± `ROZRZUT_CZEKANIA` (losowo, `crypto.randomInt`),
 * nie dłużej niż `MAKS_CZAS_WYROWNANIA_MS`. Stały czas równy średniej różniłby się od prawdziwej
 * wysyłki brakiem rozrzutu — seria prób pozwalałaby je odróżnić.
 */
export function czasCzekaniaResetu(): number {
  const podstawa = czasDoWyrownania()
  const odchylenie = Math.floor(podstawa * ROZRZUT_CZEKANIA)
  const czas = podstawa + randomInt(-odchylenie, odchylenie + 1)
  return Math.max(0, Math.min(czas, MAKS_CZAS_WYROWNANIA_MS))
}

export function wyrownajCzasResetu(): Promise<void> {
  return new Promise((gotowe) => setTimeout(gotowe, czasCzekaniaResetu()))
}
