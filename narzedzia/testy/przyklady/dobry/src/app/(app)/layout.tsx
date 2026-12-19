import { Bricolage_Grotesque, Onest } from 'next/font/google'

// Komentarz z adresem http://example.com nie może uciąć reszty linii.
const naglowki = Bricolage_Grotesque({ subsets: ['latin', 'latin-ext'], variable: '--font-naglowki' })
const tekst = Onest({ subsets: ['latin', 'latin-ext'], variable: '--font-tekst' })

export default function Uklad({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pl" className={`${naglowki.variable} ${tekst.variable}`}>
      <body>
        <a href="#tresc">Przejdź do treści</a>
        <main id="tresc">{children}</main>
        <footer>© 2026 Warstwa. Drukujemy w 3–5 dni roboczych →</footer>
      </body>
    </html>
  )
}
