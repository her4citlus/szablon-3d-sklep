'use client'

import { useCart } from '@payloadcms/plugin-ecommerce/client/react'
import { X } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'

import { Ikona } from '@/components/sklep/Ikona'
import { Ilosc } from '@/components/sklep/Ilosc'
import { useSzuflada } from '@/components/sklep/koszyk/Szuflada'
import { useStanUrlopu } from '@/components/sklep/uklad/stanUrlopu'
import type { PozycjaKoszyka } from '@/lib/sklep/koszyk'
import { pozycjeKoszyka, sumaKoszyka, sztukWKoszyku } from '@/lib/sklep/koszyk'
import { opisNapisu } from '@/lib/sklep/napis'
import { odmiana } from '@/lib/sklep/tekst'
import { komunikatWstrzymania, type Urlop } from '@/lib/sklep/urlop'
import { formatujCene } from '@/lib/sklep/waluta'

interface SzufladaKoszykaProps {
  darmowaDostawaOdGroszy: number
  /** Cena najtańszej płatnej dostawy albo null, gdy każda jest darmowa. */
  najtanszaDostawaGrosze: number | null
  /** Ustawienia przerwy; przy „nie przyjmuj zamówień” zamiast przejścia do zamówienia jest komunikat. */
  urlop: Urlop | null
  /** Dzień renderu na serwerze („RRRR-MM-DD”, czas polski). */
  dzis: string
}

interface WierszProps {
  pozycja: PozycjaKoszyka
  zablokowany: boolean
  naMniej: () => void
  naWiecej: () => void
  naUsun: () => void
  naPrzejscie: () => void
}

function adresPozycji(pozycja: PozycjaKoszyka): string {
  const kolor = pozycja.kolor ? `?kolor=${encodeURIComponent(pozycja.kolor.id)}` : ''
  return `/produkt/${pozycja.slug}${kolor}`
}

function Wiersz({ pozycja, zablokowany, naMniej, naWiecej, naUsun, naPrzejscie }: WierszProps) {
  const wybor = [pozycja.kolor?.nazwa, pozycja.rozmiar?.nazwa, opisNapisu(pozycja.napis)]
    .filter(Boolean)
    .join(' · ')
  return (
    <li className="pozycja" data-testid="koszyk-pozycja">
      <div className="pozycja__kafel">
        {pozycja.zdjecie && (
          <Image src={pozycja.zdjecie.url} alt="" width={176} height={176} sizes="88px" quality={90} />
        )}
      </div>
      <div>
        <Link className="pozycja__nazwa" href={adresPozycji(pozycja)} onClick={naPrzejscie}>
          {pozycja.nazwa}
        </Link>
        {wybor && (
          <p className="pozycja__wybor">
            {pozycja.kolor && (
              <span className="kropka" style={{ '--kolor': pozycja.kolor.hex } as React.CSSProperties} />
            )}
            {wybor}
          </p>
        )}
      </div>
      <span className="pozycja__cena cena">
        {formatujCene(pozycja.cenaSztukiGrosze * pozycja.ilosc)}
      </span>
      <div className="pozycja__dol">
        <Ilosc
          mala
          ilosc={pozycja.ilosc}
          zablokowana={zablokowany}
          czego={pozycja.nazwa}
          naMniej={naMniej}
          naWiecej={naWiecej}
        />
        <button
          className="pozycja__usun"
          type="button"
          aria-disabled={zablokowany || undefined}
          onClick={() => {
            if (!zablokowany) naUsun()
          }}
        >
          Usuń<span className="vh">: {pozycja.nazwa}</span>
        </button>
      </div>
    </li>
  )
}

/** Szuflada koszyka: natywny <dialog> wysuwany z prawej. Stan koszyka trzyma wtyczka ecommerce. */
export function SzufladaKoszyka({
  darmowaDostawaOdGroszy,
  najtanszaDostawaGrosze,
  urlop,
  dzis,
}: SzufladaKoszykaProps) {
  const { cart, decrementItem, incrementItem, isLoading, removeItem } = useCart()
  const przerwa = useStanUrlopu(urlop, dzis)
  const { dialog, zamknij } = useSzuflada()

  const pozycje = pozycjeKoszyka(cart)
  const sztuk = sztukWKoszyku(pozycje)
  const suma = sumaKoszyka(pozycje)
  const brakuje = Math.max(darmowaDostawaOdGroszy - suma, 0)
  const postep = darmowaDostawaOdGroszy > 0 ? Math.min(suma / darmowaDostawaOdGroszy, 1) : 1
  const uwagaODostawie =
    brakuje > 0 && najtanszaDostawaGrosze !== null
      ? `Dostawę wybierzesz w następnym kroku, od ${formatujCene(najtanszaDostawaGrosze)}.`
      : 'Dostawę wybierzesz w następnym kroku.'

  return (
    <dialog
      ref={dialog}
      className="szuflada"
      aria-labelledby="szuflada-tytul"
      data-testid="koszyk-szuflada"
      // Kliknięcie w zasłonę (czyli w sam <dialog>, poza układem) zamyka szufladę.
      onClick={(zdarzenie) => {
        if (zdarzenie.target === zdarzenie.currentTarget) zamknij()
      }}
    >
      <div className="szuflada__uklad">
        <div className="szuflada__glowka">
          <h2 className="szuflada__tytul" id="szuflada-tytul" tabIndex={-1}>
            Koszyk
            {sztuk > 0 && (
              <span className="szuflada__ile">
                {sztuk} {odmiana(sztuk, 'rzecz', 'rzeczy', 'rzeczy')}
              </span>
            )}
          </h2>
          <button className="ikona-przycisk" type="button" aria-label="Zamknij koszyk" onClick={zamknij}>
            <Ikona znak={X} />
          </button>
        </div>

        {pozycje.length === 0 ? (
          <div className="szuflada__tresc szuflada__tresc--pusta">
            <div className="pusty">
              <p className="pusty__tytul">Koszyk jest pusty.</p>
              <p className="pusty__tekst">Wybierz rzecz i kolor filamentu, a pojawi się tutaj.</p>
              <Link className="przycisk przycisk--tusz" href="/sklep" onClick={zamknij}>
                Zobacz rzeczy
              </Link>
            </div>
          </div>
        ) : (
          <>
            <ul className="szuflada__tresc">
              {pozycje.map((pozycja) => (
                <Wiersz
                  key={pozycja.id}
                  pozycja={pozycja}
                  zablokowany={isLoading}
                  naMniej={() => void decrementItem(pozycja.id)}
                  naWiecej={() => void incrementItem(pozycja.id)}
                  naUsun={() => {
                    void removeItem(pozycja.id)
                    // Przycisk „Usuń” znika razem z pozycją; fokus wraca na tytuł szuflady.
                    document.getElementById('szuflada-tytul')?.focus()
                  }}
                  naPrzejscie={zamknij}
                />
              ))}
            </ul>
            <div className="szuflada__stopka">
              {darmowaDostawaOdGroszy > 0 && (
                <div className="prog">
                  <p>
                    {brakuje > 0 ? (
                      <>
                        Do darmowej dostawy brakuje{' '}
                        <strong className="cena">{formatujCene(brakuje)}</strong>.
                      </>
                    ) : (
                      'Masz darmową dostawę.'
                    )}
                  </p>
                  <div className="prog__tor">
                    <div className="prog__pasek" style={{ transform: `scaleX(${postep.toFixed(3)})` }} />
                  </div>
                </div>
              )}
              {/* Region stanu: po zmianie ilości albo usunięciu rzeczy czytnik ogłasza nową sumę. */}
              <p className="suma" role="status">
                <span>Suma</span>
                <span className="cena" data-testid="koszyk-suma">
                  {formatujCene(suma)}
                </span>
              </p>
              <p className="suma__uwaga">{uwagaODostawie}</p>
              {przerwa?.bezZamowien ? (
                <p className="komunikat szuflada__wstrzymane" data-testid="koszyk-przerwa">
                  {komunikatWstrzymania(przerwa)}
                </p>
              ) : (
              <Link
                className="przycisk przycisk-glowny przycisk--duzy"
                href="/zamowienie"
                data-testid="do-zamowienia"
                onClick={zamknij}
              >
                Przejdź do zamówienia
              </Link>
              )}
            </div>
          </>
        )}
      </div>
    </dialog>
  )
}
