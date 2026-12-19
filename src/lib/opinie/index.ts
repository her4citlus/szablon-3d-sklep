/**
 * Opinie dla witryny — funkcje SERWEROWE (Server Components).
 *
 * - `pobierzOpinieProduktu(id)` — widoczne opinie produktu (cache pod znacznikiem `sklep`,
 *   unieważniany przez hooki kolekcji `opinie` po każdej zmianie w panelu);
 * - `pobierzOceneZamowienia(id, token)` — sekcja „Oceń zakup” na stronie zamówienia, bez cache.
 *
 * W komponentach klienckich importuj bezpośrednio `./klient`, `./walidacja`, `./stany`, `./typy`.
 */
import configPromise from '@payload-config'
import { unstable_cache } from 'next/cache'
import { headers } from 'next/headers'
import { getPayload } from 'payload'

import { ZNACZNIK_SKLEPU } from '@/lib/sklep/odswiezanie'
import type { IdDokumentu } from '@/lib/zamowienie/typy'
import type { User } from '@/payload-types'
import { zapytajOceneZamowienia, zapytajOpinieProduktu } from './odczyt'
import type { OcenaZamowienia, OpinieProduktu } from './typy'

export type * from './typy'

/** Wersja kształtu danych w cache (jak `WERSJA_DANYCH` w `@/lib/sklep`). */
const WERSJA_DANYCH = '1'

const opinieZCache = unstable_cache(
  async (produktId: IdDokumentu) =>
    zapytajOpinieProduktu(await getPayload({ config: configPromise }), produktId),
  ['sklep', 'opinie', WERSJA_DANYCH],
  { tags: [ZNACZNIK_SKLEPU] },
)

/** Widoczne opinie produktu: średnia, liczba i najnowsze. */
export function pobierzOpinieProduktu(produktId: IdDokumentu): Promise<OpinieProduktu> {
  return opinieZCache(produktId)
}

/**
 * Sekcja „Oceń zakup” albo `null` (brak dostępu kupującego albo zamówienie niewysłane).
 * Dostęp: token z adresu strony zamówienia albo zalogowany właściciel zamówienia.
 */
export async function pobierzOceneZamowienia(
  id: string,
  token?: string | string[] | null,
): Promise<OcenaZamowienia | null> {
  const payload = await getPayload({ config: configPromise })
  const { user } = await payload.auth({ headers: await headers() })
  const uzytkownik = user && user.collection === 'users' ? (user as unknown as User) : null
  return zapytajOceneZamowienia(payload, id, {
    token: typeof token === 'string' ? token : null,
    uzytkownik,
  })
}
