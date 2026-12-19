import Image from 'next/image'
import Link from 'next/link'

import type { ProduktPozycji } from '@/lib/sklep/konto'
import { opisNapisu } from '@/lib/sklep/napis'
import { odmiana } from '@/lib/sklep/tekst'
import { formatujCene } from '@/lib/sklep/waluta'
import type { PozycjaZamowieniaWidok } from '@/lib/zamowienie/typy'

interface PozycjeZamowieniaProps {
  /** Pozycje z chwili zakupu (nazwa, kolor, rozmiar, ceny) — z `pobierzZamowienie`. */
  pozycje: PozycjaZamowieniaWidok[]
  /** Zdjęcie i adres produktu w tej samej kolejności; `null`, gdy produktu nie ma już w ofercie. */
  produkty: (ProduktPozycji | null)[]
}

/**
 * Rzeczy z zamówienia: zdjęcie w kolorze, nazwa, kolor i rozmiar, liczba sztuk i ceny.
 * Nazwy i ceny pochodzą z chwili zakupu — zmiana oferty ich nie zmienia.
 */
export function PozycjeZamowienia({ pozycje, produkty }: PozycjeZamowieniaProps) {
  return (
    <ul className="pozycje-zamowienia">
      {pozycje.map((pozycja, numer) => {
        const produkt = produkty[numer] ?? null
        const wybor = [pozycja.kolor, pozycja.rozmiar, opisNapisu(pozycja.napis)]
          .filter(Boolean)
          .join(' · ')
        const kolor = produkt?.kolorId ? `?kolor=${encodeURIComponent(produkt.kolorId)}` : ''
        return (
          // Pozycje zamówienia się nie zmieniają, więc numer pozycji jest stabilnym kluczem.
          <li className="pozycja" key={numer}>
            <div className="pozycja__kafel">
              {produkt?.zdjecie && (
                <Image src={produkt.zdjecie.url} alt="" width={176} height={176} sizes="88px" quality={90} />
              )}
            </div>
            <div>
              {produkt ? (
                <Link className="pozycja__nazwa" href={`/produkt/${produkt.slug}${kolor}`}>
                  {pozycja.nazwa}
                </Link>
              ) : (
                <p className="pozycja__nazwa">{pozycja.nazwa}</p>
              )}
              {wybor && <p className="pozycja__wybor">{wybor}</p>}
              <p className="pozycja__wybor">
                {pozycja.ilosc} {odmiana(pozycja.ilosc, 'sztuka', 'sztuki', 'sztuk')} ×{' '}
                {formatujCene(pozycja.cenaJednostkowaGrosze)}
              </p>
            </div>
            <span className="pozycja__cena">{formatujCene(pozycja.wartoscGrosze)}</span>
          </li>
        )
      })}
    </ul>
  )
}
