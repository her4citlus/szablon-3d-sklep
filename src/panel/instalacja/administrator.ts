/**
 * Tworzenie konta administratora z kodu serwera (lokalne API Payload). To jedyna droga do
 * pierwszego administratora: rejestracja w przeglądarce zawsze daje konto klienta.
 * Używa tego polecenie `pnpm admin:utworz` (`./utworzAdministratora.ts`).
 */
import type { Payload } from 'payload'

import { MIN_DLUGOSC_HASLA_ADMINISTRATORA, bladHasla } from '@/lib/bezpieczenstwo/hasla'

const WZOR_EMAILA = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export interface DaneAdministratora {
  email: string
  haslo: string
}

export type WynikAdministratora =
  | { ok: true; akcja: 'utworzono' | 'nadano-role' | 'bez-zmian'; email: string }
  | { ok: false; blad: string }

/**
 * Sprawdza adres i hasło; zwraca komunikat błędu albo `null`, gdy dane są poprawne. Hasło przechodzi
 * tę samą politykę co każde konto (`bladHasla`, te same komunikaty), a do tego musi mieć co najmniej
 * `MIN_DLUGOSC_HASLA_ADMINISTRATORA` znaków.
 */
export function sprawdzDaneAdministratora({ email, haslo }: DaneAdministratora): string | null {
  if (!WZOR_EMAILA.test(email.trim())) return 'Podaj poprawny adres e-mail administratora.'
  const wedlugPolityki = bladHasla(haslo, email)
  if (wedlugPolityki) return wedlugPolityki
  if ([...haslo].length < MIN_DLUGOSC_HASLA_ADMINISTRATORA) {
    return `Hasło administratora musi mieć co najmniej ${MIN_DLUGOSC_HASLA_ADMINISTRATORA} znaków.`
  }
  if (haslo.trim() !== haslo) return 'Hasło nie może zaczynać się ani kończyć spacją.'
  return null
}

/**
 * Tworzy konto administratora. Gdy konto o tym adresie już istnieje, tylko nadaje mu rolę
 * administratora — hasła istniejącego konta nie zmienia (robi się to w panelu albo przez
 * „Nie pamiętam hasła”).
 */
export async function utworzAdministratora(
  payload: Payload,
  dane: DaneAdministratora,
): Promise<WynikAdministratora> {
  const email = dane.email.trim().toLowerCase()
  const blad = sprawdzDaneAdministratora({ email, haslo: dane.haslo })
  if (blad) return { ok: false, blad }

  const { docs } = await payload.find({
    collection: 'users',
    where: { email: { equals: email } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const konto = docs[0]
  if (!konto) {
    await payload.create({
      collection: 'users',
      data: { email, password: dane.haslo, name: 'Administrator', roles: ['admin'] },
      overrideAccess: true,
    })
    return { ok: true, akcja: 'utworzono', email }
  }
  if (konto.roles?.includes('admin')) return { ok: true, akcja: 'bez-zmian', email }
  await payload.update({
    collection: 'users',
    id: konto.id,
    data: { roles: [...(konto.roles ?? []), 'admin'] },
    overrideAccess: true,
  })
  return { ok: true, akcja: 'nadano-role', email }
}
