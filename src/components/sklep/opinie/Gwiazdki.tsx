import { MAKS_OCENA } from '@/lib/opinie/walidacja'

interface GwiazdkiProps {
  ocena: number
  /** Tekst dla czytników ekranu; domyślnie „Ocena 4 na 5”. */
  opis?: string
}

/** „4,7” — ocena z jednym miejscem po przecinku, jak w polskim tekście. */
export const formatujOcene = (ocena: number): string =>
  ocena.toLocaleString('pl-PL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/**
 * Ocena gwiazdkami. Gwiazdki są ozdobą (`aria-hidden`), a czytnik ekranu dostaje zdanie z liczbą.
 * Średnia zaokrąglana do pełnych gwiazdek tylko na rysunku — liczba obok mówi dokładnie.
 */
export function Gwiazdki({ ocena, opis }: GwiazdkiProps) {
  const pelne = Math.min(MAKS_OCENA, Math.max(0, Math.round(ocena)))
  const tekst =
    opis ?? `Ocena ${Number.isInteger(ocena) ? ocena : formatujOcene(ocena)} na ${MAKS_OCENA}`
  return (
    <span className="gwiazdki">
      <span className="gwiazdki__znaki" aria-hidden="true">
        <span className="gwiazdki__pelne">{'★'.repeat(pelne)}</span>
        {'★'.repeat(MAKS_OCENA - pelne)}
      </span>
      <span className="vh">{tekst}</span>
    </span>
  )
}
