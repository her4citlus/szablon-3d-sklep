'use client'

import { ArrowRight } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { useState } from 'react'

import { Ikona } from '@/components/sklep/Ikona'
import { Model3D } from '@/components/sklep/model/Model3D'
import { Probki } from '@/components/sklep/produkt/Probki'
import { bezSierotek } from '@/lib/sklep/tekst'
import type { Produkt } from '@/lib/sklep/typy'
import { formatujCene } from '@/lib/sklep/waluta'
import { zdjeciaDlaKoloru } from '@/lib/sklep/wybor'

interface GoraProduktProps {
  produkt: Produkt
  /** Kolor pokazany po wejściu na stronę. */
  kolorNaStart: string | null
}

/** Produkt w górze strony głównej: model na plamie akcentu, próbki koloru i odnośnik do produktu. */
export function GoraProdukt({ produkt, kolorNaStart }: GoraProduktProps) {
  const [kolorId, ustawKolor] = useState(kolorNaStart)
  const [czyModelGotowy, ustawModelGotowy] = useState(false)
  const [czyModelZawiodl, ustawModelZawiodl] = useState(false)

  const kolor = produkt.kolory.find((k) => k.id === kolorId) ?? produkt.kolory[0] ?? null
  const wybor = zdjeciaDlaKoloru(produkt.zdjecia, kolor?.id ?? null, produkt.kolory[0]?.id ?? null)
  const zdjecie = wybor.zdjecia[0]
  const czyModel = Boolean(produkt.model3d && kolor) && !czyModelZawiodl
  // Zdjęcie zastępuje model, gdy go nie ma; pod modelem leży tylko zdjęcie w tym samym kolorze.
  const czyPokazacZdjecie = zdjecie && (!czyModel || (wybor.wKolorze && !czyModelGotowy))
  const adres = kolor
    ? `/produkt/${produkt.slug}?kolor=${encodeURIComponent(kolor.id)}`
    : `/produkt/${produkt.slug}`

  return (
    <div className="gora__produkt">
      <div className="plama-akcentu">
        {czyPokazacZdjecie && (
          <Image
            className="plama__zdjecie"
            src={zdjecie.url}
            alt={czyModel ? '' : zdjecie.alt || produkt.nazwa}
            width={zdjecie.szerokosc ?? 1000}
            height={zdjecie.wysokosc ?? 1000}
            sizes="(max-width: 759px) 100vw, 50vw"
            quality={90}
            preload
          />
        )}
        {czyModel && produkt.model3d && kolor && (
          <Model3D
            src={produkt.model3d.url}
            alt={`Model 3D: ${produkt.nazwa}`}
            hex={kolor.hex}
            naGotowy={() => ustawModelGotowy(true)}
            naBlad={() => ustawModelZawiodl(true)}
          />
        )}
      </div>
      <div className="gora__podpis">
        {produkt.kolory.length > 0 && (
          <Probki kolory={produkt.kolory} wybranyId={kolor?.id ?? null} naWybor={ustawKolor} />
        )}
        <Link className="gora__link" href={adres}>
          <span className="gora__link-nazwa">{bezSierotek(produkt.nazwa)}</span>
          <span className="gora__link-dane">
            {produkt.material ? `${produkt.material} · ` : ''}
            <span className="cena">
              {produkt.maRozneCeny ? 'od ' : ''}
              {formatujCene(produkt.cenaOdGroszy)}
            </span>
          </span>
          <Ikona znak={ArrowRight} />
        </Link>
      </div>
    </div>
  )
}
