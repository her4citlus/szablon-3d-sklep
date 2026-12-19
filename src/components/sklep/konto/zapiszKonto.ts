import type { User } from '@/payload-types'

import { odczytajBledy, type BledySerwera } from './odpowiedz'

/** Zmiany konta. `obecneHaslo` jest wymagane przy zmianie e-maila lub hasła (serwer: 400 bez niego). */
export interface ZmianyKonta {
  name?: string
  email?: string
  password?: string
  obecneHaslo?: string
}

export type WynikZapisu = { ok: true; klient: User } | ({ ok: false } & BledySerwera)

/**
 * Zmienia dane zalogowanego klienta: `PATCH /api/users/<id>` (dostęp: tylko on sam albo admin).
 * Kontrakt serwera: komentarz na górze `src/collections/Users/hooks/hasloIKonto.ts`.
 */
export async function zapiszKonto(id: User['id'], zmiany: ZmianyKonta): Promise<WynikZapisu> {
  const odpowiedz = await fetch(`/api/users/${id}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(zmiany),
  }).catch(() => null)

  if (!odpowiedz?.ok) return { ok: false, ...(await odczytajBledy(odpowiedz)) }
  const tresc: unknown = await odpowiedz.json().catch(() => null)
  const klient = (tresc as { doc?: unknown } | null)?.doc
  if (czyKlient(klient)) return { ok: true, klient }
  return { ok: false, status: odpowiedz.status, pola: {}, komunikat: null, ponowZaS: null }
}

/** Kształt, na którym polega formularz (`id`, `email`); inna treść odpowiedzi to błąd, nie klient. */
function czyKlient(wartosc: unknown): wartosc is User {
  if (typeof wartosc !== 'object' || wartosc === null) return false
  const { id, email } = wartosc as { id?: unknown; email?: unknown }
  return (typeof id === 'number' || typeof id === 'string') && typeof email === 'string'
}
