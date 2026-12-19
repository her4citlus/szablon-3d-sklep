import { formatujCene } from '@/lib/sklep/waluta'

type Props = {
  cellData?: unknown
}

/** Kolumna listy z kwotą w groszach: „16,99 zł” zamiast „1699”. */
export function KomorkaKwoty({ cellData }: Props) {
  if (typeof cellData !== 'number' || !Number.isFinite(cellData)) {
    return <span className="sklep-komorka-brak">brak</span>
  }
  return <span className="sklep-komorka-kwoty">{formatujCene(cellData)}</span>
}
