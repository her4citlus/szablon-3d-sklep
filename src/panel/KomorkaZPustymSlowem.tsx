'use client'

import { DateCell } from '@payloadcms/ui'
import type { DefaultCellComponentProps } from 'payload'

type Props = DefaultCellComponentProps & {
  /** Słowo w pustej komórce, np. „bez limitu” zamiast ogólnej kreski. */
  pusty?: string
}

const KRESKA = '—'

/**
 * Komórka listy, której puste pole ma znaczenie („Puste = bez limitu”). Payload pokazałby w niej
 * ogólną kreskę z `general:noLabel`, a pusta data byłaby po prostu białą plamą.
 */
export function KomorkaZPustymSlowem({ pusty = KRESKA, ...props }: Props) {
  const { cellData, field } = props
  if (cellData === null || cellData === undefined || cellData === '') {
    return <span className="sklep-komorka-brak">{pusty}</span>
  }
  if (field.type === 'date') return <DateCell {...props} field={field} />
  return <span>{String(cellData)}</span>
}
