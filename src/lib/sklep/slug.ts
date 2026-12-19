/**
 * Slug, czyli końcówka adresu produktu i kategorii (`/produkt/kubek-sedziego`), tworzony z nazwy.
 * Domyślna funkcja Payload wycina litery spoza ASCII („Kubek Sędziego” → `kubek-sdziego`), więc
 * polskie litery zamieniamy najpierw na łacińskie. Zmienia tylko nowe slugi — istniejących
 * w bazie nikt nie przelicza (adresy w wyszukiwarkach i linkach zostają ważne).
 */
import type { SlugField } from 'payload'

/** Typ opcji `slugify` pola slug (Payload nie eksportuje go osobno). */
type Slugify = NonNullable<NonNullable<Parameters<SlugField>[0]>['slugify']>

/** Litery, których nie rozkłada `normalize('NFD')` (ł nie jest „l z kreską” w Unicode). */
const POLSKIE: Record<string, string> = { ł: 'l', Ł: 'l' }

/** Slug z dowolnego tekstu albo `undefined`, gdy nie zostaje z niego ani jedna litera lub cyfra. */
export function utworzSlug(tekst: unknown): string | undefined {
  if (typeof tekst !== 'string') return undefined
  const slug = tekst
    .replace(/[łŁ]/g, (litera) => POLSKIE[litera] ?? litera)
    .normalize('NFD')
    // Znaki łączące (ogonki, kreski, akcenty) po rozłożeniu liter: ą → a + ˛.
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[\s_-]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return slug || undefined
}

/** Funkcja `slugify` dla `slugField()` — ta sama w produktach i kategoriach. */
export const slugZNazwy: Slugify = ({ valueToSlugify }) => utworzSlug(valueToSlugify)
