type Props = {
  cellData?: unknown
}

/**
 * Kolumna „Rozstrzygnięta” spraw płatności (lista spraw i tabela w zamówieniu): nierozstrzygnięta
 * sprawa dostaje wyróżnioną plakietkę, rozstrzygnięta — przygaszoną.
 */
export function KomorkaSprawy({ cellData }: Props) {
  if (cellData === true) {
    return <span className="sklep-stan sklep-stan--sprawa-rozstrzygnieta">Rozstrzygnięta</span>
  }
  return <span className="sklep-stan sklep-stan--sprawa-otwarta">Do sprawdzenia</span>
}
