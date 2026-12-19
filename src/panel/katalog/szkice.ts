import type { CollectionConfig } from 'payload'

/**
 * Szkice z autozapisem, ale sprawdzane jak zwykły zapis. Bez sprawdzania Payload tworzy dokument
 * już przy otwarciu „Stwórz nowy” (widok dokumentu w `@payloadcms/next`), więc porzucony formularz
 * produktu albo szuflada nowego wariantu zostawiały na liście pusty szkic. Ze sprawdzaniem dokument
 * powstaje dopiero po pierwszym zapisie z wymaganymi polami, a autozapis działa dalej dla zapisanych.
 */
export function szkiceZeSprawdzaniem(
  wersje: CollectionConfig['versions'],
): CollectionConfig['versions'] {
  const obecne = typeof wersje === 'object' ? wersje : {}
  const szkice = typeof obecne.drafts === 'object' ? obecne.drafts : { autosave: true }
  return { ...obecne, drafts: { ...szkice, validate: true } }
}
