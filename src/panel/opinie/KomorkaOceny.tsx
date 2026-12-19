import { MAKS_OCENA } from '@/lib/opinie/walidacja'

type Props = {
  cellData?: unknown
}

/** Kolumna „Ocena” na liście opinii: gwiazdki i liczba (dla czytników ekranu „4 z 5”). */
export function KomorkaOceny({ cellData }: Props) {
  if (typeof cellData !== 'number') return <span className="sklep-komorka-brak">brak</span>
  return (
    <span className="sklep-ocena">
      <span aria-hidden="true">
        {'★'.repeat(cellData)}
        {'☆'.repeat(Math.max(0, MAKS_OCENA - cellData))}
      </span>
      <span className="visually-hidden">{`${cellData} z ${MAKS_OCENA}`}</span>
    </span>
  )
}
