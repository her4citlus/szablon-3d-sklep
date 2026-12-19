import { headers } from 'next/headers'

import { checkRole } from '@/access/utilities'
import { LIMITY, czyNaglowekOdProxy } from '@/lib/bezpieczenstwo/limitProb'
import { liczbaZaufanychProxy } from '@/lib/bezpieczenstwo/srodowisko.mjs'
import type { User } from '@/payload-types'

type Props = {
  user?: User | null
}

/**
 * Sklep stoi za proxy (`X-Forwarded-For` dopisał ktoś przed sklepem, nie sam Next — patrz
 * `czyNaglowekOdProxy`), a `ZAUFANE_PROXY` nie jest ustawione (albo 0): limity prób biorą wtedy adres
 * połączenia, czyli adres proxy — jeden dla wszystkich klientów.
 */
export function czyOstrzecOProxy(
  naglowki: Headers,
  env: Record<string, string | undefined> = process.env,
): boolean {
  return liczbaZaufanychProxy(env) === 0 && czyNaglowekOdProxy(naglowki)
}

/**
 * Stały pasek nad panelem dla administratora, dopóki konfiguracja proxy jest błędna.
 * Wyświetla go `OstrzezenieHasla` (to samo miejsce w `admin.components.header`).
 */
export async function OstrzezenieProxy({ user }: Props) {
  if (!user || !checkRole(['admin'], user)) return null
  if (!czyOstrzecOProxy(await headers())) return null
  return (
    <div className="sklep-ostrzezenie" role="status">
      <p>
        Sklep działa za proxy, a w pliku .env nie ustawiono ZAUFANE_PROXY: limity prób liczą
        wszystkich klientów jako jeden adres; {LIMITY.logowanie.limit} błędnych logowań zablokuje
        logowanie wszystkim, także Tobie. Ustaw ZAUFANE_PROXY=1 (opis w docs/WDROZENIE.md) i uruchom
        sklep ponownie.
      </p>
    </div>
  )
}
