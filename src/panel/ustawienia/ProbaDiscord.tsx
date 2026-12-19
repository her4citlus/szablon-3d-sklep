'use client'

import { Button, useFormModified } from '@payloadcms/ui'
import { useState } from 'react'

/**
 * Przycisk „Wyślij wiadomość próbną” pod adresem webhooka Discord. Wysyła na adres ZAPISANY
 * w ustawieniach (`POST /api/panel/discord/proba`, tylko administrator), więc przy niezapisanych
 * zmianach najpierw prosi o zapis.
 */
export function ProbaDiscord() {
  const zmienione = useFormModified()
  const [wToku, setWToku] = useState(false)
  const [wynik, setWynik] = useState<{ ok: boolean; tekst: string } | null>(null)

  const wyslij = async () => {
    setWToku(true)
    setWynik(null)
    try {
      const odpowiedz = await fetch('/api/panel/discord/proba', {
        method: 'POST',
        credentials: 'same-origin',
      })
      const dane = (await odpowiedz.json().catch(() => null)) as {
        komunikat?: unknown
        blad?: unknown
      } | null
      const tekst = typeof dane?.komunikat === 'string' ? dane.komunikat : dane?.blad
      setWynik({
        ok: odpowiedz.ok,
        tekst:
          typeof tekst === 'string' ? tekst : 'Nie udało się wysłać wiadomości. Spróbuj ponownie.',
      })
    } catch {
      setWynik({
        ok: false,
        tekst: 'Brak połączenia ze sklepem. Sprawdź internet i spróbuj ponownie.',
      })
    } finally {
      setWToku(false)
    }
  }

  return (
    <div className="sklep-proba-discord">
      <Button buttonStyle="secondary" size="medium" disabled={wToku || zmienione} onClick={wyslij}>
        {wToku ? 'Wysyłam…' : 'Wyślij wiadomość próbną'}
      </Button>
      <p
        className={`sklep-proba-discord__opis${wynik && !wynik.ok && !zmienione ? ' sklep-proba-discord__opis--blad' : ''}`}
        role="status"
      >
        {zmienione
          ? 'Najpierw zapisz zmiany — wiadomość idzie na zapisany adres.'
          : (wynik?.tekst ?? 'Sprawdź, czy wiadomość dochodzi na wybrany kanał.')}
      </p>
    </div>
  )
}
