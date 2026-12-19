'use client'

import { useEffect } from 'react'

import './awaria.css'

interface AwariaProps {
  /** To, co rzucono. Klientowi nic z tego nie pokazujemy; trafia tylko do konsoli przeglądarki. */
  error: unknown
  /** Next 16: ponownie pobiera i renderuje to, co zawiodło. */
  retry: () => void
}

/**
 * Awaria samego układu strony (np. baza nie odpowiada przy pobieraniu ustawień sklepu).
 * `error.tsx` takich błędów nie łapie, bo leży wewnątrz układu. Ta strona zastępuje cały układ,
 * więc ma własne <html> i <body> i nie korzysta z danych sklepu.
 */
export default function Awaria({ error, retry }: AwariaProps) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <html lang="pl">
      <body className="awaria">
        <title>Strona chwilowo nie działa</title>
        <main className="awaria__ramka">
          <h1 className="awaria__tytul">Strona chwilowo nie działa</h1>
          <p className="awaria__tekst">
            Nie udało się wczytać sklepu. To błąd po naszej stronie. Spróbuj ponownie za chwilę.
          </p>
          <div className="awaria__akcje">
            <button
              className="awaria__przycisk awaria__przycisk--glowny"
              type="button"
              onClick={() => retry()}
            >
              Spróbuj ponownie
            </button>
            {/* Zwykły odnośnik: pełne przeładowanie strony odtwarza układ od zera. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a className="awaria__przycisk" href="/">
              Strona główna
            </a>
          </div>
        </main>
      </body>
    </html>
  )
}
