'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'

import {
  ETYKIETY_STATUSU,
  STATUSY_ZAMOWIENIA,
  type StatusZamowienia,
} from '@/lib/zamowienie/statusy'
import { EksportCsv } from '@/panel/eksport/EksportCsv'
import { PARAMETR_SPRAW, SPRAWY_DO_SPRAWDZENIA, adresZamowienZeSprawami } from './filtrSpraw'

const LISTA = '/admin/collections/orders'
const PARAMETR_STANU = 'where[and][0][status][equals]'

const SKROTY: Record<StatusZamowienia, string> = {
  ...ETYKIETY_STATUSU,
  'oczekuje-na-platnosc': 'Czeka na płatność',
  oplacone: 'Opłacone — do druku',
}

/** Ustawienia listy, które skrót ma zostawić w spokoju (sortowanie, liczba wierszy, szukany tekst). */
const ZACHOWYWANE = ['sort', 'limit', 'search'] as const

function adresFiltru(stan: StatusZamowienia | null, obecne: URLSearchParams): string {
  const parametry = new URLSearchParams()
  for (const nazwa of ZACHOWYWANE) {
    const wartosc = obecne.get(nazwa)
    if (wartosc) parametry.set(nazwa, wartosc)
  }
  if (stan) parametry.set(PARAMETR_STANU, stan)
  const zapytanie = parametry.toString()
  return zapytanie ? `${LISTA}?${zapytanie}` : LISTA
}

/** Szybkie filtry stanu (i zamówień ze sprawą płatności do sprawdzenia) nad listą oraz eksport do CSV. */
export function FiltryZamowien() {
  const parametry = useSearchParams()
  const wybrany = parametry.get(PARAMETR_STANU)
  const zeSprawami = parametry.get(PARAMETR_SPRAW) === SPRAWY_DO_SPRAWDZENIA
  // Inny filtr (np. z pulpitu albo ustawiony ręcznie) nie podświetla żadnego skrótu.
  const maInnyFiltr =
    !wybrany && (zeSprawami || [...parametry.keys()].some((k) => k.startsWith('where')))

  return (
    <div className="sklep-filtry">
      <p className="sklep-filtry__opis">
        Zamówienia złożone w sklepie. Kliknij numer, żeby zobaczyć szczegóły i zmienić stan.
      </p>
      <nav className="sklep-filtry__stany" aria-label="Filtruj zamówienia według stanu">
        <Link
          href={adresFiltru(null, parametry)}
          className="sklep-filtry__skrot"
          aria-current={!wybrany && !maInnyFiltr ? 'page' : undefined}
        >
          Wszystkie
        </Link>
        {STATUSY_ZAMOWIENIA.map((stan) => (
          <Link
            key={stan}
            href={adresFiltru(stan, parametry)}
            className="sklep-filtry__skrot"
            aria-current={wybrany === stan ? 'page' : undefined}
          >
            {SKROTY[stan]}
          </Link>
        ))}
        <Link
          href={adresZamowienZeSprawami()}
          className="sklep-filtry__skrot"
          aria-current={zeSprawami && !wybrany ? 'page' : undefined}
        >
          Płatność do sprawdzenia
        </Link>
      </nav>
      <details className="sklep-filtry__eksport">
        <summary>Pobierz zamówienia jako plik CSV</summary>
        <EksportCsv />
      </details>
    </div>
  )
}
