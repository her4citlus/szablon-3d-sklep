import type { Plugin } from 'payload'

/**
 * Ukrywa zakładkę „API” na ekranach dokumentów (podgląd surowego JSON-a). Sprzedawcy do niczego
 * się nie przydaje, a zachęca do klikania w dane techniczne. Dotyczy wszystkich kolekcji i globali,
 * także dodanych przez wtyczki, więc działa jako wtyczka po nich. Samo REST API działa bez zmian.
 */
export const bezZakladkiApi: Plugin = (config) => ({
  ...config,
  collections: (config.collections ?? []).map((kolekcja) => ({
    ...kolekcja,
    admin: { ...kolekcja.admin, hideAPIURL: true },
  })),
  globals: (config.globals ?? []).map((global) => ({
    ...global,
    admin: { ...global.admin, hideAPIURL: true },
  })),
})
