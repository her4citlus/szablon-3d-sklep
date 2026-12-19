import Link from 'next/link'
import type { Payload } from 'payload'

import { checkRole } from '@/access/utilities'
import type { User } from '@/payload-types'

import { czyHasloZInstalacji } from './hasloInstalacyjne'
import { OstrzezenieProxy } from './OstrzezenieProxy'

type Props = {
  payload: Payload
  user?: User | null
}

/**
 * Paski bezpieczeństwa nad panelem (jedyny wpis w `admin.components.header`):
 * - błędna konfiguracja proxy (`OstrzezenieProxy`);
 * - zalogowany administrator nadal ma hasło z instalacji (z pliku `.env`). Znika sam po zmianie
 *   hasła. Do przeglądarki trafia tylko ten tekst — hasło nie opuszcza serwera.
 */
export async function OstrzezenieHasla({ payload, user }: Props) {
  if (!user || !checkRole(['admin'], user)) return null
  const proxy = await OstrzezenieProxy({ user })
  const haslo = await czyHasloZInstalacji(payload, user.id)
  if (!proxy && !haslo) return null
  return (
    <>
      {proxy}
      {haslo && (
        <div className="sklep-ostrzezenie" role="status">
          <p>
            To konto ma nadal hasło wpisane przy instalacji sklepu. Zmień je na własne, zanim sklep
            zacznie przyjmować zamówienia.
          </p>
          <Link href="/admin/account">Zmień hasło</Link>
        </div>
      )}
    </>
  )
}
