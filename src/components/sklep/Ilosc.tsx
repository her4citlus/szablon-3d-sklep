'use client'

import { Minus, Plus } from 'lucide-react'
import { useState } from 'react'

import { Ikona } from '@/components/sklep/Ikona'
import { MAKS_SZTUK_POZYCJI } from '@/lib/sklep/koszyk'

interface IloscProps {
  ilosc: number
  /** Mniejsza wersja do pozycji koszyka. */
  mala?: boolean
  /** Gdy podane, liczba jest polem do wpisania (strona produktu). */
  naWpisanie?: (ilosc: number) => void
  naMniej: () => void
  naWiecej: () => void
  zablokowana?: boolean
  /** Dopisek dla czytników ekranu, np. nazwa produktu w koszyku. */
  czego?: string
}

/**
 * Licznik ilości: minus, liczba, plus.
 *
 * Przyciski są wyłączane przez `aria-disabled`, a nie `disabled`: wyłączony przycisk gubi fokus,
 * a tu wyłącza się na chwilę po każdym kliknięciu (koszyk zapisuje zmianę).
 */
export function Ilosc({
  ilosc,
  mala = false,
  naWpisanie,
  naMniej,
  naWiecej,
  zablokowana = false,
  czego,
}: IloscProps) {
  // Tekst w trakcie pisania; `null` znaczy „pokaż bieżącą ilość”. Dzięki temu pole da się wyczyścić.
  const [wpisywane, ustawWpisywane] = useState<string | null>(null)
  const dopisek = czego ? `: ${czego}` : ''
  const czyBezMniej = zablokowana || ilosc <= 1
  const czyBezWiecej = zablokowana || ilosc >= MAKS_SZTUK_POZYCJI

  return (
    <div className={mala ? 'ilosc ilosc--mala' : 'ilosc'} role="group" aria-label={`Ilość${dopisek}`}>
      <button
        className="ilosc__przycisk"
        type="button"
        aria-label="Mniej"
        aria-disabled={czyBezMniej || undefined}
        onClick={() => {
          if (!czyBezMniej) naMniej()
        }}
      >
        <Ikona znak={Minus} mala />
      </button>
      {naWpisanie ? (
        <input
          className="ilosc__liczba"
          data-testid="ilosc"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          aria-label="Liczba sztuk"
          value={wpisywane ?? ilosc}
          onChange={(zdarzenie) => {
            const cyfry = zdarzenie.target.value.replace(/[^0-9]/g, '').slice(0, 2)
            ustawWpisywane(cyfry)
            const liczba = Number.parseInt(cyfry, 10)
            if (!Number.isNaN(liczba)) {
              naWpisanie(Math.min(Math.max(liczba, 1), MAKS_SZTUK_POZYCJI))
            }
          }}
          onBlur={() => ustawWpisywane(null)}
          onFocus={(zdarzenie) => zdarzenie.target.select()}
        />
      ) : (
        <span className="ilosc__liczba" aria-live="polite">
          {ilosc}
        </span>
      )}
      <button
        className="ilosc__przycisk"
        type="button"
        aria-label="Więcej"
        aria-disabled={czyBezWiecej || undefined}
        onClick={() => {
          if (!czyBezWiecej) naWiecej()
        }}
      >
        <Ikona znak={Plus} mala />
      </button>
    </div>
  )
}
