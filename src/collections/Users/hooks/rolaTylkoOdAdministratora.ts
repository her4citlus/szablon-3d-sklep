import type { FieldHook } from 'payload'

import { checkRole } from '@/access/utilities'
import type { User } from '@/payload-types'

type Role = NonNullable<User['roles']>

/**
 * Rolę administratora nadaje tylko inny administrator (w panelu) albo kod serwera: `pnpm seed`
 * i `pnpm admin:utworz` (lokalne API). Nigdy publiczna rejestracja.
 *
 * Zwykłą rejestrację zatrzymuje już `access` pola `roles`. Ten hook zamyka drogę, która pomija
 * kontrolę dostępu pól: ekran i endpoint Payload „pierwszy użytkownik” (`/api/users/first-register`)
 * tworzą konto z `overrideAccess: true`, więc na pustej bazie każdy, kto pierwszy otworzył adres
 * sklepu, mógł podać `roles: ['admin']`. Teraz takie konto powstaje jako zwykły klient.
 */
export const rolaTylkoOdAdministratora: FieldHook<User, Role | null | undefined> = ({
  req,
  value,
}) => {
  if (!value?.includes('admin')) return value
  if (req.payloadAPI === 'local') return value
  if (req.user && checkRole(['admin'], req.user as User)) return value

  const bezAdministratora = value.filter((rola) => rola !== 'admin')
  req.payload.logger.warn({
    msg: 'Odrzucono próbę nadania roli administratora przez publiczne API (konto powstaje jako klient).',
  })
  return bezAdministratora.length > 0 ? bezAdministratora : ['customer']
}
