/**
 * Kod rabatowy w wycenie zamówienia (serwer). Kod czytany z bazy przy każdym zamówieniu — to, co
 * pokazał formularz, nie ma znaczenia; ulga to zawsze koszt dostawy policzony przez serwer.
 */
import type { Payload } from 'payload'

import type { KodRabatowy } from '@/payload-types'
import type { IdDokumentu } from '@/lib/zamowienie/typy'
import { KOMUNIKATY_KODU, WZOR_KODU, normalizujKod, ocenKod, type OcenaKodu } from './zasady'

/** Kod przyjęty do zamówienia: zapisywany w zamówieniu i zajmowany po jego utworzeniu. */
export interface KodWZamowieniu {
  id: KodRabatowy['id']
  kod: string
  ulgaGrosze: number
}

/** Kod z bazy (bez względu na wielkość liter wpisu) albo `null`; wpis spoza wzoru nie trafia do bazy. */
export async function znajdzKod(payload: Payload, wpis: unknown): Promise<KodRabatowy | null> {
  const kod = normalizujKod(wpis)
  if (!WZOR_KODU.test(kod)) return null
  const wynik = await payload.find({
    collection: 'kody-rabatowe',
    where: { kod: { equals: kod } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return wynik.docs[0] ?? null
}

export async function ocenWpisKodu(
  payload: Payload,
  wpis: unknown,
  warunki: { kwotaPozycjiGrosze: number; idDostawy: IdDokumentu | null },
): Promise<{ ocena: OcenaKodu; kod: KodRabatowy | null }> {
  const kod = await znajdzKod(payload, wpis)
  return { ocena: ocenKod(kod, warunki), kod }
}

/**
 * Ulga z kodu przy składaniu zamówienia. `{ blad }` — kod podany, ale nie działa (zamówienie nie
 * powstaje, klient widzi powód). `{ kod: null }` — bez kodu albo dostawa i tak jest bezpłatna
 * (wtedy kod nie zużywa użycia).
 */
export async function ulgaZKodu(
  payload: Payload,
  wpis: string | undefined,
  warunki: { kwotaPozycjiGrosze: number; idDostawy: IdDokumentu; cenaDostawyGrosze: number },
): Promise<{ kod: KodWZamowieniu | null } | { blad: string }> {
  if (!wpis) return { kod: null }
  const { ocena, kod } = await ocenWpisKodu(payload, wpis, warunki)
  if (!ocena.ok || !kod) return { blad: KOMUNIKATY_KODU[ocena.ok ? 'niewazny' : ocena.powod] }
  if (warunki.cenaDostawyGrosze <= 0) return { kod: null }
  return { kod: { id: kod.id, kod: kod.kod, ulgaGrosze: warunki.cenaDostawyGrosze } }
}

/** Pola zamówienia z kodem (grupa `kodRabatowy`); znacznik użycia ustawia dopiero `zajmijUzycieKodu`. */
export function kodDoZamowienia(kod: KodWZamowieniu | null) {
  return kod
    ? { kod: kod.kod, ulgaGrosze: kod.ulgaGrosze, kodId: kod.id, uzycieZajete: false }
    : undefined
}
