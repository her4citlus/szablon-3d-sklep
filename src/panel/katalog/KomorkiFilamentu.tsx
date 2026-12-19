import { WZOR_HEX } from '@/lib/sklep/stale'
import { formatujCene } from '@/lib/sklep/waluta'

type PropsKomorki = {
  cellData?: unknown
}

/** Kolumna „Kolor”: próbka i kod koloru; rozmiary nie mają koloru, więc komórka zostaje pusta. */
export function KomorkaKoloru({ cellData }: PropsKomorki) {
  if (typeof cellData !== 'string' || !WZOR_HEX.test(cellData)) {
    return <span className="sklep-komorka-brak">nie dotyczy</span>
  }
  return (
    <span className="sklep-komorka-koloru">
      <span className="sklep-komorka-koloru__probka" style={{ backgroundColor: cellData }} />
      {cellData.toUpperCase()}
    </span>
  )
}

/** Kolumna „Dostępność”: słowem, a nie „prawda/fałsz”. */
export function KomorkaDostepnosci({ cellData }: PropsKomorki) {
  return cellData === true ? (
    <span className="sklep-stan sklep-stan--anulowane">Chwilowo brak</span>
  ) : (
    <span>Dostępny</span>
  )
}

/** Kolumna „Dopłata”: kwota w złotych zamiast groszy; kolory nie mają dopłaty. */
export function KomorkaDoplaty({ cellData }: PropsKomorki) {
  if (typeof cellData !== 'number') return <span className="sklep-komorka-brak">nie dotyczy</span>
  return <span>{cellData === 0 ? 'bez dopłaty' : `+${formatujCene(cellData)}`}</span>
}

/** Komórka dla pól tekstowych, które przy części wierszy są puste. */
export function KomorkaOpcjonalna({ cellData }: PropsKomorki) {
  if (cellData === null || cellData === undefined || cellData === '') {
    return <span className="sklep-komorka-brak">nie dotyczy</span>
  }
  return <span>{String(cellData)}</span>
}
