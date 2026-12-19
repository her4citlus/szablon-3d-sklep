import Link from 'next/link'

import type { ZamowienieNaLiscie } from '@/lib/sklep/konto'
import { odmiana } from '@/lib/sklep/tekst'
import { formatujCene } from '@/lib/sklep/waluta'

import { formatujDate, nazwaStanu, sztukWZamowieniu, tytulZamowienia } from './formaty'

interface ListaZamowienProps {
  zamowienia: ZamowienieNaLiscie[]
}

/** Wiersze zamówień: numer sklepu, data, liczba sztuk, kwota razem, stan i odnośnik do szczegółów. */
export function ListaZamowien({ zamowienia }: ListaZamowienProps) {
  if (zamowienia.length === 0) {
    return (
      <div className="pusto-konta">
        <p>Nie masz jeszcze żadnych zamówień.</p>
        <Link className="przycisk przycisk--tusz" href="/sklep">
          Przejdź do sklepu
        </Link>
      </div>
    )
  }

  return (
    <ul className="wiersze">
      {zamowienia.map((zamowienie) => {
        const sztuk = sztukWZamowieniu(zamowienie)
        const stan = nazwaStanu(zamowienie.status)
        const tytul = tytulZamowienia(zamowienie)
        const dane = [
          `${sztuk} ${odmiana(sztuk, 'sztuka', 'sztuki', 'sztuk')}`,
          typeof zamowienie.amount === 'number' ? `razem ${formatujCene(zamowienie.amount)}` : null,
        ].filter(Boolean)
        return (
          <li className="wiersz" key={zamowienie.id}>
            <div>
              <p className="wiersz__tytul">
                {tytul}
                <span className="wiersz__data">
                  <time dateTime={zamowienie.createdAt}>{formatujDate(zamowienie.createdAt)}</time>
                </span>
              </p>
              <p className="wiersz__dane">{dane.join(' · ')}</p>
            </div>
            <div className="wiersz__akcje">
              {stan && <span className="stan">{stan}</span>}
              <Link className="przycisk przycisk--kafel przycisk--maly" href={`/konto/zamowienia/${zamowienie.id}`}>
                Szczegóły<span className="vh">: {tytul}</span>
              </Link>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
