/**
 * Hooki `beforeOperation` kolekcji `users` dotyczące hasła i danych logowania.
 *
 * - `politykaHasla` (A-05): każde ustawienie hasła (rejestracja, zmiana, reset, seed) przechodzi
 *   przez `bladHasla` — czytelny błąd 400 po polsku;
 * - `rejestracjaBezZdradzania` (A-12): zajęty adres przy rejestracji daje ogólny komunikat;
 * - `wymagajObecnegoHasla` (A-13): klient (nie administrator), który przez API zmienia swój e-mail
 *   albo hasło, musi podać obecne hasło w polu `obecneHaslo`. Kontrakt dla witryny:
 *   `PATCH /api/users/<id>` z `{ email?, password?, obecneHaslo }`. Błędne hasło = 400 na polu
 *   `obecneHaslo`; próby liczy limit `potwierdzenieHasla` (429 po przekroczeniu).
 */
import { APIError, ValidationError, type CollectionBeforeOperationHook, type PayloadRequest } from 'payload'

import { checkRole } from '@/access/utilities'
import { KOMUNIKAT_LIMITU, kluczEmail, sprawdzLimit } from '@/lib/bezpieczenstwo/limitProb'
import { bladHasla, czyHasloPasuje } from '@/lib/bezpieczenstwo/hasla'
import type { User } from '@/payload-types'

export const POLE_OBECNEGO_HASLA = 'obecneHaslo'

export const KOMUNIKAT_REJESTRACJI =
  'Nie udało się utworzyć konta z tym adresem e-mail. Jeśli masz już konto, zaloguj się albo zresetuj hasło.'

type Dane = Record<string, unknown>

const bladPola = (path: string, message: string): ValidationError =>
  new ValidationError({ collection: 'users', errors: [{ path, message }] })

async function emailKonta(req: PayloadRequest, id: unknown): Promise<string | null> {
  if (typeof id !== 'string' && typeof id !== 'number') return null
  const konto = await req.payload.findByID({
    collection: 'users',
    id,
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
    select: { email: true },
  })
  return konto?.email ?? null
}

async function emailPoTokenieResetu(req: PayloadRequest, token: unknown): Promise<string | null> {
  if (typeof token !== 'string' || !token) return null
  const wynik = await req.payload.find({
    collection: 'users',
    where: { resetPasswordToken: { equals: token } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    showHiddenFields: true,
  })
  return wynik.docs[0]?.email ?? null
}

export const politykaHasla: CollectionBeforeOperationHook = async ({ args, operation, req }) => {
  if (operation !== 'create' && operation !== 'update' && operation !== 'resetPassword') return args
  const dane = (args.data ?? {}) as Dane
  if (dane.password === undefined || dane.password === null) {
    if (operation === 'update') return args
    // create / resetPassword bez hasła: Payload sam zgłosi brak (lub konto bez hasła z panelu).
    if (operation === 'resetPassword') throw bladPola('password', bladHasla(undefined) as string)
    return args
  }
  let email: string | null = typeof dane.email === 'string' ? dane.email : null
  if (!email && operation === 'update') {
    email = await emailKonta(req, (args as { id?: unknown }).id ?? req.user?.id)
  }
  if (!email && operation === 'resetPassword') email = await emailPoTokenieResetu(req, dane.token)
  const blad = bladHasla(dane.password, email)
  if (blad) throw bladPola('password', blad)
  return args
}

export const rejestracjaBezZdradzania: CollectionBeforeOperationHook = async ({ args, operation, req }) => {
  if (operation !== 'create' || req.payloadAPI === 'local') return args
  const email = kluczEmail((args.data as Dane | undefined)?.email)
  if (!email) return args
  const istniejace = await req.payload.find({
    collection: 'users',
    where: { email: { equals: email } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: {},
  })
  if (istniejace.docs.length > 0) throw bladPola('email', KOMUNIKAT_REJESTRACJI)
  return args
}

export const wymagajObecnegoHasla: CollectionBeforeOperationHook = async ({ args, operation, req }) => {
  if (operation !== 'update') return args
  const dane = { ...((args.data ?? {}) as Dane) }
  const podane = dane[POLE_OBECNEGO_HASLA]
  delete dane[POLE_OBECNEGO_HASLA]
  const bezPola = { ...args, data: dane }

  const uzytkownik = req.user as (User & { collection?: string }) | null | undefined
  if (req.payloadAPI === 'local' || !uzytkownik || checkRole(['admin'], uzytkownik)) return bezPola

  const zmianaHasla = dane.password !== undefined && dane.password !== null
  const zmianaEmaila =
    typeof dane.email === 'string' && kluczEmail(dane.email) !== kluczEmail(uzytkownik.email)
  if (!zmianaHasla && !zmianaEmaila) return bezPola

  const limit = sprawdzLimit('potwierdzenieHasla', String(uzytkownik.id))
  if (!limit.dozwolone) throw new APIError(KOMUNIKAT_LIMITU, 429, { ponowZaS: limit.ponowZaS }, true)

  const komunikat = 'Podaj obecne hasło, żeby zmienić e-mail lub hasło.'
  if (typeof podane !== 'string' || !podane) throw bladPola(POLE_OBECNEGO_HASLA, komunikat)
  const zapis = await req.payload.findByID({
    collection: 'users',
    id: uzytkownik.id,
    depth: 0,
    overrideAccess: true,
    showHiddenFields: true,
    disableErrors: true,
  })
  const pasuje = await czyHasloPasuje(podane, (zapis ?? {}) as { hash?: string; salt?: string })
  if (!pasuje) throw bladPola(POLE_OBECNEGO_HASLA, 'Obecne hasło jest nieprawidłowe.')
  return bezPola
}
