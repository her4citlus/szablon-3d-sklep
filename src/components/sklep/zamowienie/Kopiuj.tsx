'use client'

import { useEffect, useState } from 'react'

interface KopiujProps {
  /** Tekst trafiający do schowka (może różnić się od pokazanego, np. rachunek bez spacji). */
  tekst: string
  /** Co jest kopiowane, w bierniku — dla czytników ekranu, np. „numer rachunku”. */
  czego: string
}

const CZAS_POTWIERDZENIA_MS = 2500

type Stan = 'gotowy' | 'skopiowano' | 'blad'

/** Przycisk kopiowania jednej wartości z danych do przelewu. */
export function Kopiuj({ tekst, czego }: KopiujProps) {
  const [stan, setStan] = useState<Stan>('gotowy')

  useEffect(() => {
    // Znika tylko potwierdzenie; komunikat o błędzie zostaje, dopóki klient nie spróbuje ponownie.
    if (stan !== 'skopiowano') return
    const zegar = setTimeout(() => setStan('gotowy'), CZAS_POTWIERDZENIA_MS)
    return () => clearTimeout(zegar)
  }, [stan])

  async function kopiuj() {
    try {
      await navigator.clipboard.writeText(tekst)
      setStan('skopiowano')
    } catch {
      // Brak zgody przeglądarki albo strona bez https — wartość zostaje na ekranie do przepisania.
      setStan('blad')
    }
  }

  return (
    <span className="kopiuj">
      <button className="przycisk przycisk--kafel przycisk--maly" type="button" onClick={kopiuj}>
        {/* Nazwa dostępna zaczyna się od widocznego słowa (WCAG 2.5.3): „Kopiuj …” albo „Skopiowano …”. */}
        {stan === 'skopiowano' ? 'Skopiowano' : 'Kopiuj'}
        <span className="vh"> {czego}</span>
      </button>
      {/* Stały region: czytnik słyszy pełne zdanie o wyniku kopiowania. */}
      <span className={stan === 'blad' ? 'kopiuj__stan' : 'vh'} role="status">
        {stan === 'skopiowano' && `Skopiowano ${czego}.`}
        {stan === 'blad' && 'Nie udało się skopiować — przepisz ręcznie.'}
      </span>
    </span>
  )
}
