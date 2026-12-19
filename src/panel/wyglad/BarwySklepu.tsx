import type { Payload } from 'payload'
import type { ReactNode } from 'react'

import { BIEL } from '@/lib/sklep/kontrast'

import { ZMIENNE_KROJOW } from './kroje'
import { pobierzMarke } from './marka'

type Props = {
  children?: ReactNode
  payload: Payload
}

/**
 * Akcent sklepu jako zmienne CSS panelu (`--sklep-akcent`, `--sklep-na-akcencie`,
 * `--sklep-akcent-najazd`); reszta barw
 * jest w `src/app/(payload)/custom.scss`. Wartość przechodzi przez wzór #RRGGBB w `pobierzMarke`,
 * więc do arkusza stylów nie trafi nic poza kolorem.
 */
export async function BarwySklepu({ children, payload }: Props) {
  const marka = await pobierzMarke(payload)
  // Najazd przesuwa akcent od koloru tekstu (jak `--akcent-najazd` w witrynie): przy ciemnym
  // tekście rozjaśnia, przy białym przyciemnia — kontrast rośnie i nie powstaje drugi odcień.
  const ciemnyTekst = marka.naAkcencie !== BIEL
  const najazd = ciemnyTekst ? '#FFFFFF' : '#000000'
  const zmienne = `:root{--sklep-akcent:${marka.akcent};--sklep-na-akcencie:${marka.naAkcencie};--sklep-akcent-najazd:color-mix(in srgb,${marka.akcent} 86%,${najazd})}`
  return (
    <>
      <style>{zmienne}</style>
      {/* Kroje z next/font: nazwy rodzin mają cudzysłowy, które React w zwykłym tekście <style>
          zamienia na encje (CSS by ich nie odczytał). Treść jest stała — patrz `kroje.ts`. */}
      <style dangerouslySetInnerHTML={{ __html: ZMIENNE_KROJOW }} />
      {children}
    </>
  )
}
