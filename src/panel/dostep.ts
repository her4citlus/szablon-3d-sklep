/**
 * Kontrola dostępu endpointów panelu (`/api/panel/*`): tylko zalogowany administrator.
 * Gość dostaje 401, zalogowany klient 403. Sesja z ciasteczka przechodzi kontrolę CSRF Payload
 * (`csrf` w konfiguracji): żądanie z obcej domeny nie jest rozpoznawane jako zalogowane.
 */
import type { PayloadRequest } from 'payload'

import { checkRole } from '@/access/utilities'
import type { User } from '@/payload-types'

export const BEZ_CACHE = { 'Cache-Control': 'no-store' } as const

export function odpowiedzPanelu(tresc: unknown, status = 200): Response {
  return Response.json(tresc, { status, headers: BEZ_CACHE })
}

export function bladPanelu(status: number, komunikat: string): Response {
  return odpowiedzPanelu({ blad: komunikat }, status)
}

export function administratorZ(req: PayloadRequest): User | null {
  const uzytkownik = req.user
  if (!uzytkownik || uzytkownik.collection !== 'users') return null
  return checkRole(['admin'], uzytkownik as unknown as User)
    ? (uzytkownik as unknown as User)
    : null
}

/** Administrator albo gotowa odpowiedź odmowy (401 bez logowania, 403 bez roli administratora). */
export function wymagajAdministratora(req: PayloadRequest): User | Response {
  if (!req.user) return bladPanelu(401, 'Zaloguj się do panelu.')
  return administratorZ(req) ?? bladPanelu(403, 'Ta czynność jest tylko dla administratora sklepu.')
}
