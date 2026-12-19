'use client'

import { SKRYPT_MOTYWU } from '@/components/sklep/uklad/motyw'

/**
 * Skrypt motywu do <head> (wzór z docs Next: „Preventing flash before hydration”).
 * W HTML z serwera to zwykły skrypt — wykonuje się przy parsowaniu, przed pierwszym malowaniem,
 * więc motyw nie miga. Gdy układ rysuje przeglądarka (np. strona „nie znaleziono” w trybie
 * deweloperskim), React dostaje `text/plain` i nie ostrzega „Encountered a script tag”; motyw
 * przywraca wtedy `PrzelacznikMotywu`. `suppressHydrationWarning` godzi różnicę atrybutu `type`.
 */
export function SkryptMotywu() {
  return (
    <script
      type={typeof window === 'undefined' ? 'text/javascript' : 'text/plain'}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: SKRYPT_MOTYWU }}
    />
  )
}
