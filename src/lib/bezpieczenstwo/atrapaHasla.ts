/**
 * Atrapa sprawdzenia hasła przy logowaniu na nieznany adres e-mail. Payload liczy pbkdf2 tylko dla
 * istniejącego konta (`payload/dist/auth/operations/login.js`: brak konta → błąd od razu), więc po
 * czasie odpowiedzi dało się odróżnić „jest konto” od „nie ma konta”. Atrapa robi tę samą pracę
 * co `authenticateLocalStrategy`: pbkdf2-sha256, klucz 32 bajty, sól 32 losowe bajty jako hex,
 * liczba iteracji z `config.auth.passwordHashIterations` (domyślnie 600 000).
 * Stare konta z hashem sprzed zmiany (25 000 iteracji) liczą się szybciej — to różnica po stronie
 * Payload; znika po pierwszym logowaniu (Payload przelicza hash).
 */
import crypto from 'node:crypto'

const DLUGOSC_KLUCZA = 32
const DLUGOSC_SOLI = 32

export function atrapaHasla(haslo: string, iteracje: number): Promise<void> {
  const sol = crypto.randomBytes(DLUGOSC_SOLI).toString('hex')
  return new Promise((gotowe) => {
    // Wynik i błąd są bez znaczenia — liczy się tylko czas pracy.
    crypto.pbkdf2(haslo, sol, iteracje, DLUGOSC_KLUCZA, 'sha256', () => gotowe())
  })
}
