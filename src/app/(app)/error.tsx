'use client'

import Link from 'next/link'
import { useEffect } from 'react'

import { bezSierotek } from '@/lib/sklep/tekst'

interface BladStronyProps {
  /** To, co rzucono. Klientowi nic z tego nie pokazujemy; trafia tylko do konsoli przeglądarki. */
  error: unknown
  /** Next 16: ponownie pobiera i renderuje segment, w którym wystąpił błąd. */
  retry: () => void
}

export default function BladStrony({ error, retry }: BladStronyProps) {
  useEffect(() => {
    // Szczegóły dla sprzedawcy w narzędziach przeglądarki; w produkcji Next podaje tylko digest.
    console.error(error)
  }, [error])

  return (
    <div className="ramka">
      <div className="blad-strony">
        <h1 className="blad-strony__tytul">Coś poszło nie tak</h1>
        <p className="blad-strony__tekst">
          {bezSierotek(
            'Nie udało się wczytać tej strony. Spróbuj ponownie za chwilę albo wróć na stronę główną.',
          )}
        </p>
        <div className="blad-strony__akcje">
          <button className="przycisk przycisk--tusz" type="button" onClick={() => retry()}>
            Spróbuj ponownie
          </button>
          <Link className="przycisk przycisk--kafel" href="/">
            Strona główna
          </Link>
        </div>
      </div>
    </div>
  )
}
