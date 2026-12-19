import { ETYKIETY_STATUSU, czyStatusZamowienia } from '@/lib/zamowienie/statusy'

type Props = {
  cellData?: unknown
}

/** Kolumna „Stan” na liście zamówień: ta sama plakietka co na pulpicie i w widoku zamówienia. */
export function KomorkaStanu({ cellData }: Props) {
  if (!czyStatusZamowienia(cellData)) return <span className="sklep-komorka-brak">nieznany</span>
  return <span className={`sklep-stan sklep-stan--${cellData}`}>{ETYKIETY_STATUSU[cellData]}</span>
}
