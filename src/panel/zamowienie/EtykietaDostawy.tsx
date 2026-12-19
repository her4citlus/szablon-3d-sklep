'use client'

import { FieldLabel } from '@payloadcms/ui'

type Props = {
  /** Ścieżkę pola dostaje tylko formularz zamówienia; nagłówek kolumny listy jej nie ma. */
  path?: string
}

/**
 * Etykieta pola `dostawa.nazwa`. Na liście zamówień Payload pisał w nagłówku „Dostawa > Sposób
 * dostawy” i przy 1440 px ostatnia kolumna nie mieściła się na ekranie — tam wystarczy „Dostawa”.
 * W formularzu zamówienia zostaje pełna etykieta pod nagłówkiem grupy „Dostawa”.
 */
export function EtykietaDostawy({ path }: Props) {
  if (!path) return <>Dostawa</>
  return <FieldLabel label="Sposób dostawy" path={path} />
}
