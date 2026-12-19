'use client'

import { Button } from '@payloadcms/ui'
import { useState } from 'react'

const ADRES = '/api/panel/kopia-zapasowa'
const ZAPASOWA_NAZWA = 'kopia-sklepu.db'

/** Nazwa pliku z nagłówka `Content-Disposition` (serwer podaje ją z datą). */
function nazwaZNaglowka(naglowek: string | null): string {
  const nazwa = /filename="([^"]+)"/.exec(naglowek ?? '')?.[1]
  return nazwa && /^[\w.-]+$/.test(nazwa) ? nazwa : ZAPASOWA_NAZWA
}

async function komunikatBledu(odpowiedz: Response): Promise<string> {
  try {
    const dane = (await odpowiedz.json()) as { blad?: unknown }
    if (typeof dane.blad === 'string') return dane.blad
  } catch {
    // bez treści JSON
  }
  return 'Nie udało się pobrać kopii. Spróbuj ponownie za chwilę.'
}

/**
 * Przycisk „Pobierz kopię zapasową”: POST do endpointu panelu (tylko administrator, sesja
 * z ciasteczka tej samej domeny), a plik zapisuje przeglądarka.
 */
export function PrzyciskKopii() {
  const [trwa, setTrwa] = useState(false)
  const [blad, setBlad] = useState<string | null>(null)

  const pobierz = async () => {
    setTrwa(true)
    setBlad(null)
    try {
      const odpowiedz = await fetch(ADRES, { method: 'POST', credentials: 'same-origin' })
      if (!odpowiedz.ok) {
        setBlad(await komunikatBledu(odpowiedz))
        return
      }
      const plik = await odpowiedz.blob()
      const adres = URL.createObjectURL(plik)
      const link = document.createElement('a')
      link.href = adres
      link.download = nazwaZNaglowka(odpowiedz.headers.get('Content-Disposition'))
      document.body.append(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(adres)
    } catch {
      setBlad('Brak połączenia ze sklepem. Sprawdź internet i spróbuj ponownie.')
    } finally {
      setTrwa(false)
    }
  }

  return (
    <div className="sklep-kopia__akcja">
      <Button type="button" buttonStyle="secondary" size="medium" onClick={pobierz} disabled={trwa}>
        {trwa ? 'Przygotowuję kopię…' : 'Pobierz kopię zapasową'}
      </Button>
      {blad && (
        <p className="sklep-akcje__blad" role="alert">
          {blad}
        </p>
      )}
    </div>
  )
}
