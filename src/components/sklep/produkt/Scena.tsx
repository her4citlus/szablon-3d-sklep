'use client'

import { Rotate3d } from 'lucide-react'
import Image from 'next/image'
import { useState } from 'react'

import { Ikona } from '@/components/sklep/Ikona'
import { Model3D } from '@/components/sklep/model/Model3D'
import type { KolorFilamentu, Produkt } from '@/lib/sklep/typy'
import { altZdjecia, zdjeciaDlaKoloru } from '@/lib/sklep/wybor'

export type TrybSceny = '3d' | 'zdjecia'

interface ScenaProps {
  produkt: Produkt
  kolor: KolorFilamentu | null
  tryb: TrybSceny
  naTryb: (tryb: TrybSceny) => void
}

const TRYBY: { tryb: TrybSceny; nazwa: string }[] = [
  { tryb: '3d', nazwa: '3D' },
  { tryb: 'zdjecia', nazwa: 'Zdjęcia' },
]

/**
 * Scena produktu: obracany model 3D w wybranym kolorze i zdjęcia. Zdjęcia są w kolorze wyboru,
 * jeśli sklep takie ma; w innym razie pokazuje domyślne i mówi, jaki kolor na nich widać.
 */
export function Scena({ produkt, kolor, tryb, naTryb }: ScenaProps) {
  // Numer zdjęcia pamiętamy razem z kolorem: po zmianie koloru galeria wraca do pierwszego ujęcia.
  const [wybraneZdjecie, ustawWybraneZdjecie] = useState({ kolorId: kolor?.id ?? null, numer: 0 })
  const numerZdjecia = wybraneZdjecie.kolorId === (kolor?.id ?? null) ? wybraneZdjecie.numer : 0
  const ustawNumerZdjecia = (numer: number) =>
    ustawWybraneZdjecie({ kolorId: kolor?.id ?? null, numer })
  const [stanModelu, ustawStanModelu] = useState<'laduje' | 'gotowy' | 'blad'>('laduje')

  const wybor = zdjeciaDlaKoloru(produkt.zdjecia, kolor?.id ?? null, produkt.kolory[0]?.id ?? null)
  const zdjecia = wybor.zdjecia
  const zdjecie = zdjecia[Math.min(numerZdjecia, zdjecia.length - 1)]
  const czyJestModel = Boolean(produkt.model3d && kolor) && stanModelu !== 'blad'
  const czyWidacModel = czyJestModel && (tryb === '3d' || zdjecia.length === 0)
  // Zdjęcia bez przypisanego koloru pokazują pierwszy kolor produktu.
  const kolorNaZdjeciach = wybor.wKolorze ? kolor : (produkt.kolory[0] ?? null)
  const czyModelZawiodl = stanModelu === 'blad' && Boolean(produkt.model3d)
  const czyInnyKolorNaZdjeciach = Boolean(kolor && kolorNaZdjeciach && kolorNaZdjeciach.id !== kolor.id)
  // Dopóki model się wczytuje, pod nim leży zdjęcie w tym samym kolorze: jest w HTML z serwera,
  // więc strona ma treść (i LCP) przed biblioteką 3D i plikiem GLB. Zajmuje to samo miejsce co
  // model (oba wypełniają kafel o stałych proporcjach), więc nic się nie przesuwa.
  const czyZdjeciePodModelem =
    czyWidacModel && stanModelu !== 'gotowy' && !czyInnyKolorNaZdjeciach
  const czyPokazacZdjecie = Boolean(zdjecie) && (!czyWidacModel || czyZdjeciePodModelem)

  return (
    <div className="scena">
      <div className="scena__kafel">
        <div className="scena__widok">
          {/* Jeden element <Image> dla zdjęcia pod modelem i galerii: po przełączeniu na zdjęcia
              przeglądarka nie pobiera go drugi raz. Stoi przed modelem, więc model leży na nim. */}
          {czyPokazacZdjecie && zdjecie && (
            <Image
              key={zdjecie.url}
              className="scena__zdjecie"
              src={zdjecie.url}
              // Pod modelem zdjęcie jest tłem: model ma własny opis, więc czytnik go nie powtarza.
              alt={
                czyWidacModel
                  ? ''
                  : altZdjecia(zdjecie, produkt.nazwa, produkt.kolory, produkt.kolory[0]?.id ?? null)
              }
              width={zdjecie.szerokosc ?? 1000}
              height={zdjecie.wysokosc ?? 1000}
              sizes="(max-width: 899px) 100vw, 58vw"
              quality={90}
              preload
            />
          )}
          {czyJestModel && produkt.model3d && kolor && (
            <div className="scena__model" data-testid="podglad-3d" hidden={!czyWidacModel}>
              <Model3D
                src={produkt.model3d.url}
                alt={`Model 3D: ${produkt.nazwa}, kolor ${kolor.nazwa}`}
                hex={kolor.hex}
                naGotowy={() => ustawStanModelu('gotowy')}
                naBlad={() => ustawStanModelu('blad')}
              />
            </div>
          )}
        </div>
        {czyWidacModel && stanModelu === 'laduje' && (
          // Nad zdjęciem napis tylko dla czytnika ekranu: nie zasłania produktu.
          <p className={czyZdjeciePodModelem ? 'scena__stan vh' : 'scena__stan'} role="status">
            Ładuję model 3D…
          </p>
        )}
        {!czyWidacModel && zdjecia.length > 1 && (
          <div className="miniatury" role="group" aria-label="Zdjęcia produktu">
            {zdjecia.map((miniatura, numer) => (
              <button
                key={miniatura.url}
                className="miniatura"
                type="button"
                aria-label={`Zdjęcie ${numer + 1}`}
                aria-pressed={zdjecie === miniatura}
                onClick={() => ustawNumerZdjecia(numer)}
              >
                <Image src={miniatura.url} alt="" width={128} height={128} sizes="64px" />
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="scena__pasek">
        {czyJestModel && zdjecia.length > 0 && (
          <div
            className="przelacznik"
            role="group"
            aria-label="Widok produktu"
            data-testid="przelacznik-3d"
          >
            {TRYBY.map((pozycja) => (
              <button
                key={pozycja.tryb}
                className="segment"
                type="button"
                aria-pressed={czyWidacModel === (pozycja.tryb === '3d')}
                onClick={() => naTryb(pozycja.tryb)}
              >
                <span className="segment__tekst">{pozycja.nazwa}</span>
              </button>
            ))}
          </div>
        )}
        {czyWidacModel && (
          <p className="scena__wskazowka">
            <Ikona znak={Rotate3d} mala />
            Przeciągnij, żeby obrócić
          </p>
        )}
        {!czyWidacModel && (czyInnyKolorNaZdjeciach || czyModelZawiodl) && (
          <p className="scena__wskazowka" role={czyModelZawiodl ? 'status' : undefined}>
            {[
              czyModelZawiodl ? 'Nie udało się wczytać modelu 3D.' : null,
              czyInnyKolorNaZdjeciach && kolorNaZdjeciach
                ? `Na zdjęciach kolor ${kolorNaZdjeciach.nazwa}`
                : null,
            ]
              .filter(Boolean)
              .join(' ')}
          </p>
        )}
      </div>
    </div>
  )
}
