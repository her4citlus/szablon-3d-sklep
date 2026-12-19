'use client'

import { toast } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'

import { ETYKIETY_STANU_OPINII, czyStanOpinii } from '@/lib/opinie/stany'

type Props = {
  cellData?: unknown
  rowData?: { id?: number | string } & Record<string, unknown>
}

const BRAK_POLACZENIA = 'Brak połączenia ze sklepem. Sprawdź internet i spróbuj ponownie.'
const NIE_UDALO_SIE = 'Nie udało się zatwierdzić opinii. Odśwież stronę i spróbuj ponownie.'

/** Zatwierdzenie przez REST kolekcji (`PATCH /api/opinie/:id`, dostęp: tylko administrator). */
async function zatwierdz(id: number | string): Promise<string | null> {
  try {
    const odpowiedz = await fetch(`/api/opinie/${encodeURIComponent(String(id))}`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stan: 'widoczna' }),
    })
    return odpowiedz.ok ? null : NIE_UDALO_SIE
  } catch {
    return BRAK_POLACZENIA
  }
}

/**
 * Kolumna „Stan” na liście opinii: plakietka stanu, a przy opinii czekającej przycisk „Zatwierdź”
 * (jedno kliknięcie pokazuje opinię na stronie produktu).
 */
export function KomorkaStanuOpinii({ cellData, rowData }: Props) {
  const router = useRouter()
  const [wysylanie, setWysylanie] = useState(false)
  const wToku = useRef(false)

  if (!czyStanOpinii(cellData)) return <span className="sklep-komorka-brak">nieznany</span>
  const plakietka = (
    <span className={`sklep-stan sklep-stan--opinia-${cellData}`}>
      {ETYKIETY_STANU_OPINII[cellData]}
    </span>
  )
  const id = rowData?.id
  if (cellData !== 'czeka' || id == null) return plakietka

  async function kliknij() {
    if (wToku.current || id == null) return
    wToku.current = true
    setWysylanie(true)
    const blad = await zatwierdz(id)
    if (blad) {
      toast.error(blad)
    } else {
      toast.success('Opinia jest widoczna na stronie produktu.')
      router.refresh()
    }
    wToku.current = false
    setWysylanie(false)
  }

  return (
    <span className="sklep-opinia-akcje">
      {plakietka}
      <button
        type="button"
        className="sklep-opinia-akcje__zatwierdz"
        onClick={kliknij}
        aria-disabled={wysylanie || undefined}
        data-testid={`zatwierdz-opinie-${id}`}
      >
        {wysylanie ? 'Zatwierdzam…' : 'Zatwierdź'}
      </button>
    </span>
  )
}
