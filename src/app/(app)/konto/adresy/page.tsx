import type { Metadata } from 'next'

import { ListaAdresow } from '@/components/sklep/konto/ListaAdresow'
import { adresyKlienta, wymagajKlienta } from '@/lib/sklep/konto'

export const metadata: Metadata = {
  title: 'Adresy',
  robots: { index: false, follow: false },
}

export default async function Adresy() {
  const adresy = await adresyKlienta(await wymagajKlienta('/konto/adresy'))

  return (
    <>
      <header className="strona__glowka">
        <h1 className="strona__tytul">Adresy</h1>
        <p className="strona__wstep">Adresy dostawy, które podstawiamy przy zamówieniu.</p>
      </header>
      <ListaAdresow poczatkowe={adresy} />
    </>
  )
}
