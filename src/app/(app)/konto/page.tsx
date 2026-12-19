import type { Metadata } from 'next'
import Link from 'next/link'

import { FormularzDanych } from '@/components/sklep/konto/FormularzDanych'
import { FormularzHasla } from '@/components/sklep/konto/FormularzHasla'
import { ListaZamowien } from '@/components/sklep/konto/ListaZamowien'
import { wymagajKlienta, zamowieniaKlienta } from '@/lib/sklep/konto'

const OSTATNICH_ZAMOWIEN = 3

export const metadata: Metadata = {
  title: 'Twoje konto',
  robots: { index: false, follow: false },
}

export default async function Konto() {
  const sesja = await wymagajKlienta('/konto')
  const zamowienia = await zamowieniaKlienta(sesja, OSTATNICH_ZAMOWIEN)
  const { klient } = sesja

  return (
    <>
      <header className="strona__glowka">
        <h1 className="strona__tytul">Twoje konto</h1>
        <p className="strona__wstep">Zalogowano jako {klient.email}.</p>
      </header>

      <section aria-labelledby="konto-dane">
        <h2 className="konto__podtytul" id="konto-dane">
          Dane konta
        </h2>
        <FormularzDanych id={klient.id} nazwa={klient.name ?? ''} email={klient.email} />
      </section>

      <section aria-labelledby="konto-haslo-tytul">
        <h2 className="konto__podtytul" id="konto-haslo-tytul">
          Zmiana hasła
        </h2>
        <FormularzHasla id={klient.id} email={klient.email} />
      </section>

      <section aria-labelledby="konto-zamowienia">
        <div className="konto__glowka-sekcji">
          <h2 className="konto__podtytul" id="konto-zamowienia">
            Ostatnie zamówienia
          </h2>
          {zamowienia.length > 0 && (
            <Link className="odnosnik odnosnik--dotyk" href="/konto/zamowienia">
              Wszystkie zamówienia
            </Link>
          )}
        </div>
        <ListaZamowien zamowienia={zamowienia} />
      </section>
    </>
  )
}
