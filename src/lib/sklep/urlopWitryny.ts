/**
 * Ustawienia przerwy dla witryny: zapytanie z uprawnieniami gościa i wersja z cache pod znacznikiem
 * `sklep` (zmiana w panelu unieważnia go jak resztę danych katalogu). Cache trzyma same ustawienia,
 * a nie „czy przerwa trwa” — o tym decyduje dzień w chwili wyświetlenia (`stanUrlopu`).
 */
import configPromise from '@payload-config'
import { unstable_cache } from 'next/cache'
import { getPayload, type Payload } from 'payload'

import { ZNACZNIK_SKLEPU } from './odswiezanie'
import { urlopZUstawien, type Urlop } from './urlop'

export async function zapytajUrlop(payload: Payload): Promise<Urlop | null> {
  const ustawienia = await payload.findGlobal({
    slug: 'ustawienia-sklepu',
    depth: 0,
    overrideAccess: false,
    draft: false,
  })
  return urlopZUstawien(ustawienia.urlop)
}

const urlopZCache = unstable_cache(
  async () => zapytajUrlop(await getPayload({ config: configPromise })),
  ['sklep', 'urlop', '1'],
  { tags: [ZNACZNIK_SKLEPU] },
)

/** Ustawienia przerwy albo null, gdy przełącznik w panelu jest wyłączony. */
export function pobierzUrlop(): Promise<Urlop | null> {
  return urlopZCache()
}
