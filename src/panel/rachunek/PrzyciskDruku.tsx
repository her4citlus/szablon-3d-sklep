'use client'

import { Button } from '@payloadcms/ui'

/** „Drukuj / zapisz jako PDF” — okno drukowania przeglądarki (tam też zapis do PDF). */
export function PrzyciskDruku() {
  return (
    <Button type="button" buttonStyle="primary" size="medium" onClick={() => window.print()}>
      Drukuj / zapisz jako PDF
    </Button>
  )
}
