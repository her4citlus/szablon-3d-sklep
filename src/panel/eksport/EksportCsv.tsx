'use client'

import { Button } from '@payloadcms/ui'
import { useId, useState, type FormEvent } from 'react'

import { ETYKIETY_STATUSU, STATUSY_ZAMOWIENIA } from '@/lib/zamowienie/statusy'

/**
 * Formularz pobrania zamówień jako pliku CSV. Zwykły formularz GET do endpointu panelu
 * (`/api/panel/zamowienia/eksport`, tylko administrator) — przeglądarka sama zapisuje plik.
 */
export function EksportCsv() {
  const idPol = useId()
  const [blad, setBlad] = useState<string | null>(null)

  const sprawdz = (zdarzenie: FormEvent<HTMLFormElement>) => {
    const dane = new FormData(zdarzenie.currentTarget)
    const od = String(dane.get('od') ?? '')
    const doDnia = String(dane.get('do') ?? '')
    if (od && doDnia && od > doDnia) {
      zdarzenie.preventDefault()
      setBlad('Data „od” jest późniejsza niż data „do”. Popraw zakres.')
      return
    }
    setBlad(null)
  }

  return (
    <form
      className="sklep-eksport"
      method="get"
      action="/api/panel/zamowienia/eksport"
      onSubmit={sprawdz}
    >
      <div className="sklep-eksport__pola">
        <label htmlFor={`${idPol}-od`}>
          Od dnia
          <input id={`${idPol}-od`} type="date" name="od" />
        </label>
        <label htmlFor={`${idPol}-do`}>
          Do dnia
          <input id={`${idPol}-do`} type="date" name="do" />
        </label>
        <label htmlFor={`${idPol}-status`}>
          Stan
          <select id={`${idPol}-status`} name="status" defaultValue="">
            <option value="">Wszystkie</option>
            {STATUSY_ZAMOWIENIA.map((s) => (
              <option key={s} value={s}>
                {ETYKIETY_STATUSU[s]}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" buttonStyle="secondary" size="medium">
          Pobierz plik CSV
        </Button>
      </div>
      <p className="sklep-eksport__opis">
        Plik otworzysz w Excelu, LibreOffice albo Arkuszach Google. Puste daty oznaczają wszystkie
        zamówienia.
      </p>
      {blad && (
        <p className="sklep-akcje__blad" role="alert">
          {blad}
        </p>
      )}
    </form>
  )
}
