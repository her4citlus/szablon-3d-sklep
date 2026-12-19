import type { Payload } from 'payload'
import { cache } from 'react'

import type { Product } from '@/payload-types'

type Props = {
  payload: Payload
  rowData?: Partial<Product>
}

const idZdjecia = (obraz: unknown): number | null => {
  if (typeof obraz === 'number') return obraz
  if (obraz && typeof obraz === 'object' && typeof (obraz as { id?: unknown }).id === 'number') {
    return (obraz as { id: number }).id
  }
  return null
}

/** Adres pierwszego zdjęcia produktu; wynik pamiętany w obrębie jednego żądania. */
const adresZdjecia = cache(async (payload: Payload, id: number): Promise<string | null> => {
  const plik = await payload.findByID({
    collection: 'media',
    id,
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
    // Adres pliku Payload wylicza z nazwy pliku, więc bierzemy oba pola.
    select: { url: true, filename: true },
  })
  return plik?.url ?? null
})

/**
 * Lista pobiera tylko pola pokazanych kolumn, więc galerii zwykle nie ma w wierszu —
 * wtedy czytamy samą galerię produktu.
 */
const pierwszeZdjecie = cache(async (payload: Payload, idProduktu: number): Promise<unknown> => {
  const produkt = await payload.findByID({
    collection: 'products',
    id: idProduktu,
    depth: 0,
    draft: true,
    overrideAccess: true,
    disableErrors: true,
    select: { gallery: true },
  })
  return produkt?.gallery?.[0]?.image
})

/** Kolumna „Zdjęcie” na liście produktów: pierwsze zdjęcie z galerii albo puste pole. */
export async function MiniaturaProduktu({ payload, rowData }: Props) {
  const zWiersza = rowData?.gallery?.[0]?.image
  const obraz =
    zWiersza ?? (typeof rowData?.id === 'number' ? await pierwszeZdjecie(payload, rowData.id) : null)
  const id = idZdjecia(obraz)
  const adres = id != null ? await adresZdjecia(payload, id) : null
  return adres ? (
    // Jedna mała grafika na wiersz; `next/image` nie jest tu potrzebny.
    // eslint-disable-next-line @next/next/no-img-element
    <img className="sklep-miniatura" src={adres} alt="" width={44} height={44} loading="lazy" />
  ) : (
    <span className="sklep-miniatura sklep-miniatura--brak" aria-label="Brak zdjęcia" role="img" />
  )
}

/** Pole `miniatura` istnieje tylko jako kolumna listy — w formularzu produktu nic nie rysuje. */
export function BezPola() {
  return null
}
