'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const POZYCJE = [
  { adres: '/konto', nazwa: 'Dane konta', dokladnie: true },
  { adres: '/konto/zamowienia', nazwa: 'Zamówienia', dokladnie: false },
  { adres: '/konto/adresy', nazwa: 'Adresy', dokladnie: true },
]

function czyBiezaca(sciezka: string, adres: string, dokladnie: boolean): boolean {
  return dokladnie ? sciezka === adres : sciezka === adres || sciezka.startsWith(`${adres}/`)
}

/** Nawigacja konta; bieżąca pozycja ma aria-current="page" (także na szczegółach zamówienia). */
export function NawigacjaKonta() {
  const sciezka = usePathname()

  return (
    <nav className="konto__nawigacja" aria-label="Konto">
      {POZYCJE.map((pozycja) => (
        <Link
          key={pozycja.adres}
          href={pozycja.adres}
          aria-current={czyBiezaca(sciezka, pozycja.adres, pozycja.dokladnie) ? 'page' : undefined}
        >
          {pozycja.nazwa}
        </Link>
      ))}
      <Link href="/wyloguj" prefetch={false}>
        Wyloguj się
      </Link>
    </nav>
  )
}
