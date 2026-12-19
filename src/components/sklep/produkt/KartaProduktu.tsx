import Image from 'next/image'
import Link from 'next/link'
import type { CSSProperties } from 'react'

import { bezSierotek, liniaDanych } from '@/lib/sklep/tekst'
import type { ProduktSkrot } from '@/lib/sklep/typy'
import { formatujCene } from '@/lib/sklep/waluta'
import { zdjeciaDlaKoloru } from '@/lib/sklep/wybor'

const NAJWIECEJ_KROPEK = 5
const ROZMIARY_KAFLA = '(max-width: 759px) 50vw, (max-width: 999px) 33vw, 320px'

interface KartaProduktuProps {
  produkt: ProduktSkrot
  /** Kafle widoczne od razu po wejściu ładują zdjęcie bez zwłoki. */
  czyNaGorze?: boolean
}

/** Karta produktu w siatce. Element listy: wstawiaj bezpośrednio w <ul className="siatka">. */
export function KartaProduktu({ produkt, czyNaGorze = false }: KartaProduktuProps) {
  // Zdjęcie w kolorze domyślnym, a po najechaniu drugie ujęcie w tym samym kolorze.
  const kolorDomyslny = produkt.kolory[0]?.id ?? null
  const [pierwsze, drugie] = zdjeciaDlaKoloru(produkt.zdjecia, kolorDomyslny, kolorDomyslny).zdjecia
  const kropki = produkt.kolory.slice(0, NAJWIECEJ_KROPEK)
  const reszta = produkt.kolory.length - kropki.length
  const dane = liniaDanych(produkt)

  return (
    <li>
      <Link className="karta" href={`/produkt/${produkt.slug}`} data-testid="kafel-produktu">
        <div className={drugie ? 'kafel kafel--dwa' : 'kafel'}>
          {pierwsze && (
            <Image
              className="kafel__zdjecie kafel__zdjecie--pierwsze"
              src={pierwsze.url}
              alt={pierwsze.alt || produkt.nazwa}
              width={pierwsze.szerokosc ?? 1000}
              height={pierwsze.wysokosc ?? 1000}
              sizes={ROZMIARY_KAFLA}
              quality={90}
              loading={czyNaGorze ? 'eager' : 'lazy'}
            />
          )}
          {drugie && (
            <Image
              className="kafel__zdjecie kafel__zdjecie--drugie"
              src={drugie.url}
              alt=""
              width={drugie.szerokosc ?? 1000}
              height={drugie.wysokosc ?? 1000}
              sizes={ROZMIARY_KAFLA}
              quality={90}
              loading="lazy"
            />
          )}
          {produkt.nowosc && <span className="kafel__znak">Nowość</span>}
        </div>
        <h3 className="karta__nazwa">{bezSierotek(produkt.nazwa)}</h3>
        <p className="karta__dane">{dane}</p>
        <div className="karta__dol">
          <span className="cena">
            {produkt.maRozneCeny ? 'od ' : ''}
            {formatujCene(produkt.cenaOdGroszy)}
          </span>
          {kropki.length > 0 && (
            <span
              className="kropki"
              role="img"
              aria-label={`Kolory: ${produkt.kolory.map((k) => k.nazwa).join(', ')}`}
            >
              {kropki.map((kolor) => (
                <span
                  key={kolor.id}
                  className="kropka"
                  style={{ '--kolor': kolor.hex } as CSSProperties}
                />
              ))}
              {reszta > 0 && <span className="kropki__reszta">+{reszta}</span>}
            </span>
          )}
        </div>
      </Link>
    </li>
  )
}
