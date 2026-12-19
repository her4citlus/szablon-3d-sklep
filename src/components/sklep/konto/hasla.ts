/**
 * Polityka haseł po stronie przeglądarki: tylko to, co da się sprawdzić bez serwera
 * (długość i „nie adres e-mail”). Listę popularnych haseł zna wyłącznie serwer
 * (`src/lib/bezpieczenstwo/hasla.ts`, importuje `crypto` z Node — nie do komponentów klienckich);
 * jego komunikat trafia pod pole hasła. Komunikaty są takie same jak na serwerze.
 * Czysta funkcja bez importów serwerowych.
 */

export const MIN_DLUGOSC_HASLA = 10
export const MAKS_DLUGOSC_HASLA = 256

/** Jedno zdanie pod polem nowego hasła. */
export const WYMAGANIA_HASLA = `Co najmniej ${MIN_DLUGOSC_HASLA} znaków, nie adres e-mail ani popularne hasło.`

/** Komunikat błędu albo `null`, gdy przeglądarka nie ma zastrzeżeń (resztę sprawdzi serwer). */
export function bladHaslaWPrzegladarce(haslo: string, email?: string | null): string | null {
  // Długość liczona w znakach, nie w jednostkach UTF-16 — tak samo jak na serwerze.
  if ([...haslo].length < MIN_DLUGOSC_HASLA) {
    return `Hasło musi mieć co najmniej ${MIN_DLUGOSC_HASLA} znaków.`
  }
  if (haslo.length > MAKS_DLUGOSC_HASLA) {
    return `Hasło może mieć najwyżej ${MAKS_DLUGOSC_HASLA} znaków.`
  }
  const male = haslo.trim().toLowerCase()
  const adres = (email ?? '').trim().toLowerCase()
  if (adres && (male === adres || male === adres.split('@')[0])) {
    return 'Hasło nie może być takie samo jak adres e-mail.'
  }
  return null
}
