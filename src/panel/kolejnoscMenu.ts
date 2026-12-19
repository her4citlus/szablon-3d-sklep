import type { Plugin } from 'payload'

/**
 * Kolejność kolekcji w menu panelu. Payload układa grupy i pozycje w kolejności kolekcji
 * z konfiguracji, a kolekcje wtyczek (produkty, zamówienia) są dopisywane na końcu — bez tego
 * „Klienci” stali przed „Zamówieniami”, a „Kategorie” przed „Produktami”.
 * Kolekcje spoza listy zostają na końcu w dotychczasowej kolejności.
 */
const KOLEJNOSC = [
  // Sprzedaż
  'orders',
  'sprawy-platnosci',
  'users',
  'opinie',
  'kody-rabatowe',
  // Katalog
  'products',
  'categories',
  'variantOptions',
  'variantTypes',
  'modele3d',
  'media',
  // Treść
  'pytania',
  // Ustawienia
  'dostawy',
  // Poza menu (`admin.group: false`), dostępne pod adresem kolekcji
  'transactions',
  'addresses',
] as const

const pozycja = (slug: string): number => {
  const indeks = (KOLEJNOSC as readonly string[]).indexOf(slug)
  return indeks === -1 ? KOLEJNOSC.length : indeks
}

export const kolejnoscMenu: Plugin = (config) => ({
  ...config,
  // Sortowanie stabilne: kolekcje o tej samej pozycji zachowują kolejność z konfiguracji.
  collections: [...(config.collections ?? [])].sort((a, b) => pozycja(a.slug) - pozycja(b.slug)),
})
