import type { Metadata } from 'next'

import { ListaZamowien } from '@/components/sklep/konto/ListaZamowien'
import { wymagajKlienta, zamowieniaKlienta } from '@/lib/sklep/konto'

export const metadata: Metadata = {
  title: 'Zamówienia',
  robots: { index: false, follow: false },
}

export default async function Zamowienia() {
  const sesja = await wymagajKlienta('/konto/zamowienia')
  const zamowienia = await zamowieniaKlienta(sesja)

  return (
    <>
      <header className="strona__glowka">
        <h1 className="strona__tytul">Zamówienia</h1>
        <p className="strona__wstep">Od najnowszego. Kliknij zamówienie, żeby zobaczyć rzeczy i adres dostawy.</p>
      </header>
      <ListaZamowien zamowienia={zamowienia} />
    </>
  )
}
