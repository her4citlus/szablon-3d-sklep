'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'

import { ETYKIETY_STANU_OPINII, STANY_OPINII, type StanOpinii } from '@/lib/opinie/stany'

import { LISTA_OPINII, PARAMETR_STANU_OPINII } from './adresy'

/** Ustawienia listy, które skrót ma zostawić w spokoju (sortowanie, liczba wierszy, szukany tekst). */
const ZACHOWYWANE = ['sort', 'limit', 'search'] as const

function adresFiltru(stan: StanOpinii | null, obecne: URLSearchParams): string {
  const parametry = new URLSearchParams()
  for (const nazwa of ZACHOWYWANE) {
    const wartosc = obecne.get(nazwa)
    if (wartosc) parametry.set(nazwa, wartosc)
  }
  if (stan) parametry.set(PARAMETR_STANU_OPINII, stan)
  const zapytanie = parametry.toString()
  return zapytanie ? `${LISTA_OPINII}?${zapytanie}` : LISTA_OPINII
}

/** Szybkie filtry stanu nad listą opinii (ten sam wygląd co nad listą zamówień). */
export function FiltryOpinii() {
  const parametry = useSearchParams()
  const wybrany = parametry.get(PARAMETR_STANU_OPINII)
  const maInnyFiltr = !wybrany && [...parametry.keys()].some((k) => k.startsWith('where'))

  return (
    <div className="sklep-filtry">
      <p className="sklep-filtry__opis">
        Opinie piszą tylko klienci, którym wysłałeś zamówienie. „Zatwierdź” pokazuje opinię na
        stronie produktu; kliknij podpis, żeby odpowiedzieć albo ukryć opinię.
      </p>
      <nav className="sklep-filtry__stany" aria-label="Filtruj opinie według stanu">
        <Link
          href={adresFiltru(null, parametry)}
          className="sklep-filtry__skrot"
          aria-current={!wybrany && !maInnyFiltr ? 'page' : undefined}
        >
          Wszystkie
        </Link>
        {STANY_OPINII.map((stan) => (
          <Link
            key={stan}
            href={adresFiltru(stan, parametry)}
            className="sklep-filtry__skrot"
            aria-current={wybrany === stan ? 'page' : undefined}
          >
            {ETYKIETY_STANU_OPINII[stan]}
          </Link>
        ))}
      </nav>
    </div>
  )
}
