/**
 * Pulpit „Płatności online do sprawdzenia”: zamówienia z co najmniej jedną nierozstrzygniętą sprawą
 * płatności (kolekcja `sprawy-platnosci`, `src/platnosci/doWyjasnienia.ts`). Sprawa schodzi
 * z pulpitu dopiero, gdy sprzedawca oznaczy ją w panelu jako rozstrzygniętą.
 */
import type { Payload } from 'payload'

import { ETYKIETY_POWODU, type PowodDoWyjasnienia } from '@/collections/Zamowienia/niezawodnosc'
import type { IdDokumentu } from '@/lib/zamowienie/typy'
import { WARUNEK_SPRAW_DO_SPRAWDZENIA } from '@/panel/zamowienie/filtrSpraw'

export interface PlatnoscDoSprawdzenia {
  id: number | string
  numer: string
  /** Powód najstarszej nierozstrzygniętej sprawy, po polsku. */
  powod: string
  zgloszonoO: string | null
  /** Ile nierozstrzygniętych spraw ma zamówienie. */
  sprawy: number
}

interface OtwarteSprawy {
  powod: PowodDoWyjasnienia | null
  zgloszonoO: string | null
  sprawy: number
}

/**
 * Zamówienia z nierozstrzygniętą sprawą. Ten sam warunek filtruje listę zamówień w panelu (adres
 * z pulpitu i skrót nad listą, filtr bazowy listy: `src/panel/zamowienie/filtrSpraw.ts`).
 */
export { WARUNEK_SPRAW_DO_SPRAWDZENIA }

const idZamowienia = (zamowienie: number | { id: number }): number =>
  typeof zamowienie === 'object' ? zamowienie.id : zamowienie

/** Najstarsza otwarta sprawa i liczba otwartych spraw każdego z podanych zamówień. */
async function otwarteSprawy(
  payload: Payload,
  zamowienia: IdDokumentu[],
): Promise<ReadonlyMap<IdDokumentu, OtwarteSprawy>> {
  if (zamowienia.length === 0) return new Map()
  const { docs } = await payload.find({
    collection: 'sprawy-platnosci',
    where: {
      and: [{ zamowienie: { in: zamowienia } }, { rozstrzygnieta: { equals: false } }],
    },
    sort: ['zgloszonoO', 'id'],
    pagination: false,
    depth: 0,
    overrideAccess: true,
    select: { zamowienie: true, powod: true, zgloszonoO: true },
  })
  return docs.reduce<ReadonlyMap<IdDokumentu, OtwarteSprawy>>((mapa, sprawa) => {
    const id = idZamowienia(sprawa.zamowienie)
    const wczesniejsza = mapa.get(id)
    const wpis: OtwarteSprawy = wczesniejsza
      ? { ...wczesniejsza, sprawy: wczesniejsza.sprawy + 1 }
      : { powod: sprawa.powod ?? null, zgloszonoO: sprawa.zgloszonoO ?? null, sprawy: 1 }
    return new Map(mapa).set(id, wpis)
  }, new Map())
}

/** Zamówienia z nierozstrzygniętymi sprawami, od najstarszych zamówień; `lacznie` — wszystkie. */
export async function pobierzPlatnosciDoSprawdzenia(
  payload: Payload,
  limit: number,
): Promise<{ lista: PlatnoscDoSprawdzenia[]; lacznie: number }> {
  const wynik = await payload.find({
    collection: 'orders',
    where: WARUNEK_SPRAW_DO_SPRAWDZENIA,
    sort: 'createdAt',
    depth: 0,
    limit,
    overrideAccess: true,
    select: { numer: true },
  })
  const sprawy = await otwarteSprawy(
    payload,
    wynik.docs.map((z) => z.id),
  )
  const lista = wynik.docs.map((z): PlatnoscDoSprawdzenia => {
    const otwarte = sprawy.get(z.id)
    return {
      id: z.id,
      numer: z.numer ?? String(z.id),
      powod: otwarte?.powod ? ETYKIETY_POWODU[otwarte.powod] : 'Do sprawdzenia',
      zgloszonoO: otwarte?.zgloszonoO ?? null,
      sprawy: otwarte?.sprawy ?? 0,
    }
  })
  return { lista, lacznie: wynik.totalDocs }
}
