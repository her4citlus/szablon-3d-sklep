/**
 * Hasła kont: polityka (A-05) i sprawdzenie obecnego hasła przy zmianie e-maila lub hasła (A-13).
 *
 * Polityka dla każdego konta (klient i administrator, także tworzone przez seed):
 * - co najmniej 10 znaków (i najwyżej 256 — dłuższe nic nie dają, a kosztują przy haszowaniu);
 * - inne niż adres e-mail i niż jego część przed „@”;
 * - spoza krótkiej listy najczęstszych haseł; nie jeden znak powtórzony.
 */
import { pbkdf2, timingSafeEqual } from 'crypto'

export const MIN_DLUGOSC_HASLA = 10
export const MAKS_DLUGOSC_HASLA = 256
/**
 * Konto zakładane poleceniem `pnpm admin:utworz` (hasło często z pliku .env) musi mieć dłuższe
 * hasło niż zwykłe konto. Pozostałe reguły i komunikaty są wspólne (`bladHasla`).
 */
export const MIN_DLUGOSC_HASLA_ADMINISTRATORA = 12

const NAJCZESTSZE = new Set([
  '1234567890',
  '0987654321',
  '12345678910',
  '123456789a',
  '1q2w3e4r5t',
  'q1w2e3r4t5',
  'qwertyuiop',
  'qwerty1234',
  'qwerty12345',
  'asdfghjkl1',
  'zaq12wsxcde',
  '1qaz2wsx3edc',
  'password12',
  'password123',
  'password1234',
  'passw0rd123',
  'iloveyou12',
  'administrator',
  'admin12345',
  'admin123456',
  'haslo12345',
  'haslo123456',
  'haslohaslo',
  'polska1234',
  'polska12345',
  'kochamcie1',
  'zaq1@wsx12',
  'abcdefghij',
  'abc1234567',
  'sklep12345',
  'welcome123',
  'changeme123',
])

/** Komunikat błędu albo `null`, gdy hasło spełnia politykę. */
export function bladHasla(haslo: unknown, email?: string | null): string | null {
  if (typeof haslo !== 'string' || [...haslo].length < MIN_DLUGOSC_HASLA) {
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
  if (NAJCZESTSZE.has(male) || /^(.)\1+$/.test(male)) {
    return 'To hasło jest zbyt popularne i łatwe do odgadnięcia. Wybierz inne, np. kilka przypadkowych słów.'
  }
  return null
}

// Format skrótu hasła Payload 3.96 (src: payload/dist/auth/strategies/local/generatePasswordSaltHash.js).
const PREFIKSY: ReadonlyArray<{ prefiks: string; iteracje: number }> = [
  { prefiks: 'pbkdf2-sha256-100k-v1:', iteracje: 100_000 },
  { prefiks: 'pbkdf2-sha256-v1:', iteracje: 600_000 },
]
const DLUGOSC_KLUCZA = 32
const STARE_ITERACJE = 25_000
const STARA_DLUGOSC_KLUCZA = 512

function parametrySkrotu(skrot: string): { hex: string; iteracje: number; dlugosc: number } {
  const znany = PREFIKSY.find((p) => skrot.startsWith(p.prefiks))
  return znany
    ? { hex: skrot.slice(znany.prefiks.length), iteracje: znany.iteracje, dlugosc: DLUGOSC_KLUCZA }
    : { hex: skrot, iteracje: STARE_ITERACJE, dlugosc: STARA_DLUGOSC_KLUCZA }
}

/** Czy hasło pasuje do zapisanego skrótu konta (porównanie w stałym czasie). */
export async function czyHasloPasuje(
  haslo: string,
  zapis: { hash?: string | null; salt?: string | null },
): Promise<boolean> {
  if (
    !zapis.hash ||
    !zapis.salt ||
    typeof haslo !== 'string' ||
    haslo.length > MAKS_DLUGOSC_HASLA
  ) {
    return false
  }
  const { hex, iteracje, dlugosc } = parametrySkrotu(zapis.hash)
  const oczekiwany = Buffer.from(hex, 'hex')
  const policzony = await new Promise<Buffer>((ok, blad) =>
    pbkdf2(haslo, zapis.salt as string, iteracje, dlugosc, 'sha256', (e, w) =>
      e ? blad(e) : ok(w),
    ),
  )
  return policzony.length === oczekiwany.length && timingSafeEqual(policzony, oczekiwany)
}
