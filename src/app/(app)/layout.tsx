import type { Metadata } from 'next'
import { Bricolage_Grotesque, Onest } from 'next/font/google'
import type { CSSProperties, ReactNode } from 'react'

import { SzufladaKoszyka } from '@/components/sklep/koszyk/SzufladaKoszyka'
import { SkryptMotywu } from '@/components/sklep/uklad/SkryptMotywu'
import { Naglowek } from '@/components/sklep/uklad/Naglowek'
import { PasekUrlopu } from '@/components/sklep/uklad/PasekUrlopu'
import { Stopka } from '@/components/sklep/uklad/Stopka'
import { pobierzDostawy, pobierzKategorie, pobierzUstawienia } from '@/lib/sklep'
import { akcentStrony } from '@/lib/sklep/akcent'
import { dzisWPolsce } from '@/lib/sklep/urlop'
import { pobierzUrlop } from '@/lib/sklep/urlopWitryny'
import { przytnijOpis } from '@/lib/sklep/metadane'
import { Providers } from '@/providers'
import { getServerSideURL } from '@/utilities/getURL'

import './tokeny.css'
import './styl/podstawa.css'
import './styl/naglowek-stopka.css'
import './styl/klocki.css'
import './styl/formularze.css'
import './styl/siatka.css'
import './styl/glowna.css'
import './styl/katalog.css'
import './styl/produkt.css'
import './styl/szuflada.css'
import './styl/strony.css'
import './styl/konto.css'
import './styl/zamowienie.css'
import './styl/urlop.css'
import './styl/kody.css'
import './styl/szerokosci.css'

// Dokładnie dwie rodziny (docs/KIERUNEK.md): nagłówki i tekst. Pliki serwuje sam sklep, nie CDN.
const krojNaglowkow = Bricolage_Grotesque({
  subsets: ['latin', 'latin-ext'],
  axes: ['opsz'],
  display: 'swap',
  variable: '--kroj-naglowki',
})

const krojTekstu = Onest({
  subsets: ['latin', 'latin-ext'],
  display: 'swap',
  variable: '--kroj-tekst',
})

export async function generateMetadata(): Promise<Metadata> {
  const ustawienia = await pobierzUstawienia()
  const opis = ustawienia.opis || ustawienia.podpis
  return {
    metadataBase: new URL(getServerSideURL()),
    title: {
      default: [ustawienia.nazwa, ustawienia.podpis].filter(Boolean).join(' – '),
      template: `%s · ${ustawienia.nazwa}`,
    },
    description: opis ? przytnijOpis(opis) : opis,
    // Strony z własnym openGraph (produkt) muszą powtórzyć siteName, locale i type — Next nie scala.
    // Obraz domyślny: opengraph-image.tsx w tym katalogu.
    openGraph: { siteName: ustawienia.nazwa, locale: 'pl_PL', type: 'website' },
    twitter: { card: 'summary_large_image' },
  }
}

export default async function UkladSklepu({ children }: { children: ReactNode }) {
  const [ustawienia, kategorie, dostawy, urlop] = await Promise.all([
    pobierzUstawienia(),
    pobierzKategorie(),
    pobierzDostawy(),
    pobierzUrlop(),
  ])
  const dzis = dzisWPolsce()
  const akcent = akcentStrony(ustawienia.akcent, ustawienia.naAkcencie)
  const platneDostawy = dostawy.metody.filter((d) => d.cenaGrosze > 0).map((d) => d.cenaGrosze)

  return (
    <html
      lang="pl"
      className={`${krojNaglowkow.variable} ${krojTekstu.variable}`}
      data-motyw={ustawienia.motyw}
      data-akcent={akcent.klucz}
      style={akcent.zmienne as CSSProperties | undefined}
      data-scroll-behavior="smooth"
      // Skrypt w <head> może zmienić data-motyw przed hydracją (wybór klienta z localStorage).
      suppressHydrationWarning
    >
      <head>
        <SkryptMotywu />
      </head>
      {/* Rozszerzenia przeglądarki (menedżery haseł, antywirusy) dopisują do <body> własne
          atrybuty, zanim React się załaduje. Bez tego tryb deweloperski zgłasza to jako błąd. */}
      <body suppressHydrationWarning>
        <a className="pomin" href="#tresc">
          Przejdź do treści
        </a>
        <Providers>
          <PasekUrlopu urlop={urlop} dzis={dzis} />
          <Naglowek
            nazwa={ustawienia.nazwa}
            logo={ustawienia.logo}
            drukZPliku={ustawienia.tresci.drukZPliku}
          />
          <main id="tresc">{children}</main>
          <Stopka ustawienia={ustawienia} kategorie={kategorie} />
          <SzufladaKoszyka
            darmowaDostawaOdGroszy={dostawy.darmowaOdGroszy ?? 0}
            najtanszaDostawaGrosze={platneDostawy.length > 0 ? Math.min(...platneDostawy) : null}
            urlop={urlop}
            dzis={dzis}
          />
        </Providers>
      </body>
    </html>
  )
}
