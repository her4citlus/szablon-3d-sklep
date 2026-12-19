import type { Metadata } from 'next'
import type { ReactNode } from 'react'

import { NawigacjaKonta } from '@/components/sklep/konto/NawigacjaKonta'
import { zalogowanyKlient } from '@/lib/sklep/konto'

export const metadata: Metadata = {
  robots: { index: false, follow: false },
}

/**
 * Układ konta: nawigacja po lewej, treść po prawej.
 *
 * Układ sprawdza logowanie tylko po to, żeby nie pokazać nawigacji gościowi. Przekierowanie na
 * `/logowanie?powrot=<ścieżka>` robi każda strona przez `wymagajKlienta` — układ nie zna bieżącej
 * ścieżki i nie renderuje się ponownie przy przejściach między stronami konta (docs Next 16,
 * „Layouts and auth checks”).
 */
export default async function UkladKonta({ children }: { children: ReactNode }) {
  const { klient } = await zalogowanyKlient()

  return (
    <div className="ramka strona">
      <div className="konto">
        {klient ? <NawigacjaKonta /> : <div />}
        <div className="konto__tresc">{children}</div>
      </div>
    </div>
  )
}
