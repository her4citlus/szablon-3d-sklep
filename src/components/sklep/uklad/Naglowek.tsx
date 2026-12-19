'use client'

import { useCart } from '@payloadcms/plugin-ecommerce/client/react'
import Link from 'next/link'
import { useState } from 'react'

import { useSzuflada } from '@/components/sklep/koszyk/Szuflada'
import { Logo } from '@/components/sklep/uklad/Logo'
import { pozycjeKoszyka, sztukWKoszyku } from '@/lib/sklep/koszyk'
import { odnosnikiNaglowka } from '@/lib/sklep/tresci'
import type { Logo as LogoSklepu } from '@/lib/sklep/typy'

interface NaglowekProps {
  nazwa: string
  logo: LogoSklepu | null
  /** Treści sklepu → „Przyjmuję druk z pliku klienta”; bez niego menu nie ma tej pozycji. */
  drukZPliku?: boolean
}

/** Nagłówek strony: logo albo nazwa sklepu z panelu, nawigacja i przycisk koszyka z licznikiem. */
export function Naglowek({ nazwa, logo, drukZPliku = true }: NaglowekProps) {
  const odnosniki = odnosnikiNaglowka(drukZPliku)
  const [czyMenuOtwarte, ustawMenu] = useState(false)
  const { cart } = useCart()
  const { otworz } = useSzuflada()
  // Ta sama liczba co w szufladzie: bez pozycji, których produkt zniknął z oferty.
  const sztuk = sztukWKoszyku(pozycjeKoszyka(cart))

  return (
    <header className="naglowek">
      <div className="ramka naglowek__ramka">
        <Logo nazwa={nazwa} logo={logo} etykieta={`${nazwa}, strona główna`} />
        <nav
          className="nawigacja"
          id="nawigacja"
          aria-label="Główna"
          data-otwarta={czyMenuOtwarte ? '' : undefined}
        >
          {odnosniki.map((odnosnik) => (
            <Link key={odnosnik.adres} href={odnosnik.adres} onClick={() => ustawMenu(false)}>
              {odnosnik.nazwa}
            </Link>
          ))}
          {/* Tylko w menu telefonu; na szerokim ekranie konto stoi obok koszyka. */}
          <Link className="nawigacja__konto" href="/konto" onClick={() => ustawMenu(false)}>
            Twoje konto
          </Link>
        </nav>
        <div className="naglowek__akcje">
          <Link className="naglowek__konto" href="/konto">
            Konto
          </Link>
          <button
            className="menu-przycisk"
            type="button"
            aria-expanded={czyMenuOtwarte}
            aria-controls="nawigacja"
            onClick={() => ustawMenu((otwarte) => !otwarte)}
          >
            Menu
          </button>
          <button
            className="koszyk-przycisk"
            type="button"
            aria-haspopup="dialog"
            data-testid="koszyk-otworz"
            onClick={() => {
              ustawMenu(false)
              otworz()
            }}
          >
            Koszyk{' '}
            <span
              className="koszyk-licznik"
              data-testid="koszyk-licznik"
              data-pelny={sztuk > 0 ? '' : undefined}
            >
              {sztuk}
            </span>
          </button>
        </div>
      </div>
    </header>
  )
}
