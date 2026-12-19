import type { Metadata } from 'next'
import Link from 'next/link'

import { bezSierotek } from '@/lib/sklep/tekst'

export const metadata: Metadata = {
  title: 'Nie ma takiej strony',
}

export default function NieMaStrony() {
  return (
    <div className="ramka">
      <div className="blad-strony">
        <p className="blad-strony__kod">404</p>
        <h1 className="blad-strony__tytul">Nie ma takiej strony</h1>
        <p className="blad-strony__tekst">
          {bezSierotek(
            'Adres jest błędny albo ta rzecz zniknęła z katalogu. Wszystko, co drukujemy, znajdziesz w sklepie.',
          )}
        </p>
        <div className="blad-strony__akcje">
          <Link className="przycisk przycisk--tusz" href="/sklep">
            Zobacz rzeczy
          </Link>
          <Link className="przycisk przycisk--kafel" href="/">
            Strona główna
          </Link>
        </div>
      </div>
    </div>
  )
}
