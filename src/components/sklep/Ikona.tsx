import type { LucideIcon } from 'lucide-react'

interface IkonaProps {
  znak: LucideIcon
  mala?: boolean
}

/** Ikona Lucide w kresce 1,75 — jedna grubość w całym sklepie (docs/KIERUNEK.md). */
export function Ikona({ znak: Znak, mala = false }: IkonaProps) {
  return (
    <Znak
      className={mala ? 'ikona ikona--mala' : 'ikona'}
      strokeWidth={1.75}
      aria-hidden="true"
      focusable="false"
    />
  )
}
