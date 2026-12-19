/**
 * Mapa witryny (`/sitemap.xml`, `src/app/sitemap.ts`) dla wyszukiwarek: strona główna, katalog,
 * kategorie (`/sklep?kategoria=…`), opublikowane produkty i strony informacyjne. Bez koszyka,
 * konta, logowania i zamówień — te strony są też zablokowane w `src/app/robots.ts`.
 * Zapytania z uprawnieniami gościa: szkice produktów nie trafiają do mapy.
 */
import type { MetadataRoute } from 'next'
import type { Payload } from 'payload'

/** Strony informacyjne sklepu (stałe trasy w `src/app/(app)`). */
export const STRONY_INFORMACYJNE = [
  '/kontakt',
  '/regulamin',
  '/polityka-prywatnosci',
  '/zwroty',
  '/formularz-odstapienia',
]

export interface DaneMapy {
  produkty: { slug: string; zmieniono: string | null }[]
  kategorie: { slug: string }[]
}

const PUBLICZNIE = { overrideAccess: false, draft: false } as const

export async function zapytajDaneMapy(payload: Payload): Promise<DaneMapy> {
  const [produkty, kategorie] = await Promise.all([
    payload.find({
      collection: 'products',
      depth: 0,
      limit: 0,
      pagination: false,
      where: { _status: { equals: 'published' } },
      select: { slug: true, updatedAt: true },
      ...PUBLICZNIE,
    }),
    payload.find({
      collection: 'categories',
      depth: 0,
      limit: 0,
      pagination: false,
      select: { slug: true },
      ...PUBLICZNIE,
    }),
  ])
  return {
    produkty: produkty.docs
      .filter((p) => p.slug)
      .map((p) => ({ slug: p.slug as string, zmieniono: p.updatedAt ?? null })),
    kategorie: kategorie.docs.filter((k) => k.slug).map((k) => ({ slug: k.slug as string })),
  }
}

/** Wpisy mapy z adresem bazowym sklepu (bez ukośnika na końcu). Czysta funkcja. */
export function zbudujMapeWitryny(adres: string, dane: DaneMapy): MetadataRoute.Sitemap {
  const baza = adres.replace(/\/+$/, '')
  return [
    { url: `${baza}/`, changeFrequency: 'weekly', priority: 1 },
    { url: `${baza}/sklep`, changeFrequency: 'weekly', priority: 0.9 },
    ...dane.kategorie.map((k) => ({
      url: `${baza}/sklep?kategoria=${encodeURIComponent(k.slug)}`,
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
    ...dane.produkty.map((p) => ({
      url: `${baza}/produkt/${encodeURIComponent(p.slug)}`,
      ...(p.zmieniono ? { lastModified: p.zmieniono } : {}),
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
    ...STRONY_INFORMACYJNE.map((sciezka) => ({
      url: `${baza}${sciezka}`,
      changeFrequency: 'yearly' as const,
      priority: 0.3,
    })),
  ]
}
