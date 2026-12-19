/**
 * Kontrakt zamówienia dla witryny — funkcje SERWEROWE (Server Components, route handlery).
 *
 * W komponentach klienckich importuj bezpośrednio:
 * - `@/lib/zamowienie/klient`  — `zlozZamowienie`, `nowyKluczIdempotencji`;
 * - `@/lib/zamowienie/schemat` — `schematZamowienia`, `sprawdzDaneZamowienia`, typ `DaneZamowienia`;
 * - `@/lib/zamowienie/statusy` — etykiety statusów;
 * - `@/lib/zamowienie/typy`    — typy wyników.
 *
 * Trasy witryny: `/zamowienie` (formularz) i `/zamowienie/[id]?token=…` (potwierdzenie).
 * Na stronie potwierdzenia: `const z = await pobierzZamowienie(params.id, searchParams.token)`,
 * a gdy `null` — `notFound()`. Parametr `?anulowano=1` (powrót z anulowanej płatności) służy
 * tylko do komunikatu — stan zamówienia zawsze pochodzi z bazy.
 */
import configPromise from '@payload-config'
import { headers } from 'next/headers'
import { getPayload } from 'payload'

import type { User } from '@/payload-types'
import type { DostawcaPlatnosciWidok, IdDokumentu, ZamowienieWidok } from './typy'
import { listaDostawcowDoZamowienia, zapytajZamowienie } from './zapytania'

export type * from './typy'
export type { DaneZamowienia, BledyPol } from './schemat'
export type { StatusZamowienia } from './statusy'

/**
 * Dostawcy płatności gotowi do użycia (z nazwą i opisem dla klienta). `przelew` jest tylko wtedy,
 * gdy w ustawieniach sklepu są dane do wpłaty; pusta lista = sklep nie przyjmuje zamówień.
 */
export async function pobierzDostawcowPlatnosci(): Promise<DostawcaPlatnosciWidok[]> {
  return listaDostawcowDoZamowienia(await getPayload({ config: configPromise }))
}

/**
 * Zamówienie do strony potwierdzenia albo `null` (brak zamówienia lub brak dostępu → 404).
 * Dostęp: poprawny `token` z adresu, zalogowany właściciel albo administrator.
 */
export async function pobierzZamowienie(
  id: IdDokumentu,
  token?: string | string[] | null,
): Promise<ZamowienieWidok | null> {
  // `searchParams` w Next może dać tablicę przy powtórzonym parametrze — wtedy brak dostępu.
  const tokenTekst = typeof token === 'string' ? token : null
  const payload = await getPayload({ config: configPromise })
  const { user } = await payload.auth({ headers: await headers() })
  const uzytkownik = user && user.collection === 'users' ? (user as unknown as User) : null
  const idLiczbowe = typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : id
  return zapytajZamowienie(payload, idLiczbowe, { token: tokenTekst, uzytkownik })
}
