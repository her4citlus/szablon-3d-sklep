'use client'

import { Button, toast, useDocumentInfo, useFormFields, useFormModified } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { rozmiarPliku } from '@/lib/drukZPliku/stale'
import { formatujDate } from '@/panel/etykiety'

const adresZapytania = (id: number | string) =>
  `/api/panel/zapytania-o-druk/${encodeURIComponent(String(id))}`

async function wyslijWycene(
  id: number | string,
): Promise<{ ok: true } | { ok: false; komunikat: string }> {
  try {
    const odpowiedz = await fetch(`${adresZapytania(id)}/wycena`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    })
    if (odpowiedz.ok) return { ok: true }
    const dane = (await odpowiedz.json().catch(() => null)) as { blad?: unknown } | null
    return {
      ok: false,
      komunikat: typeof dane?.blad === 'string' ? dane.blad : 'Nie udało się wysłać wyceny.',
    }
  } catch {
    return {
      ok: false,
      komunikat: 'Brak połączenia ze sklepem. Sprawdź internet i spróbuj ponownie.',
    }
  }
}

/**
 * Pole „Plik i wycena” w zapytaniu o druk: pobranie pliku (endpoint tylko dla administratora,
 * zawsze jako załącznik) i przycisk „Wyślij wycenę” (e-mail z zapisaną ceną i odpowiedzią).
 */
export function PlikIWycena() {
  const { id } = useDocumentInfo()
  const router = useRouter()
  const zmieniony = useFormModified()
  const nazwa = useFormFields(([pola]) => pola['plik.nazwa']?.value) as string | undefined
  const rozmiar = useFormFields(([pola]) => pola['plik.rozmiar']?.value) as number | undefined
  const wyslanaO = useFormFields(([pola]) => pola.wycenaWyslanaO?.value) as string | undefined
  const [wToku, setWToku] = useState(false)
  const [blad, setBlad] = useState<string | null>(null)

  if (id == null) return null

  async function naWyslanie() {
    if (wToku || id == null) return
    if (zmieniony) {
      setBlad('Najpierw zapisz zmiany (cenę i odpowiedź), potem wyślij wycenę.')
      return
    }
    setBlad(null)
    setWToku(true)
    const wynik = await wyslijWycene(id)
    setWToku(false)
    if (!wynik.ok) {
      setBlad(wynik.komunikat)
      return
    }
    toast.success('Wycena wysłana do klienta.')
    router.refresh()
  }

  return (
    <div className="sklep-akcje sklep-plik-zapytania">
      <p className="sklep-akcje__pytanie">Plik i wycena</p>
      <div className="sklep-akcje__przyciski">
        {/* Zwykły odnośnik: przeglądarka pobiera plik (Content-Disposition: attachment). */}
        <a
          className="btn btn--style-secondary btn--size-medium"
          href={`${adresZapytania(id)}/plik`}
          download
        >
          Pobierz plik{nazwa ? ` ${nazwa}` : ''}
          {rozmiar ? ` (${rozmiarPliku(rozmiar)})` : ''}
        </a>
        <Button buttonStyle="primary" size="medium" onClick={naWyslanie} disabled={wToku}>
          {wToku ? 'Wysyłam…' : 'Wyślij wycenę'}
        </Button>
      </div>
      <p className="sklep-akcje__opis">
        {wyslanaO
          ? `Ostatnia wycena wysłana ${formatujDate(wyslanaO)}. Ponowne wysłanie wyśle aktualną cenę i odpowiedź.`
          : 'Wpisz cenę za całość i odpowiedź, zapisz, potem wyślij wycenę. Klient dostanie ją e-mailem, a stan zmieni się na „Wycenione”.'}
      </p>
      {blad && (
        <p className="sklep-akcje__blad" role="alert">
          {blad}
        </p>
      )}
    </div>
  )
}
