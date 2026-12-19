'use client'

import { useId } from 'react'
import type { CSSProperties } from 'react'

import type { KolorFilamentu } from '@/lib/sklep/typy'

interface ProbkiProps {
  kolory: KolorFilamentu[]
  wybranyId: string | null
  naWybor: (kolorId: string) => void
  /** Na stronie produktu próbki mają data-testid z kontraktu testów. */
  czyZKontraktem?: boolean
}

const BRAK = 'chwilowo brak'

/**
 * Próbki filamentu: przyciski z aria-pressed, nazwa koloru w aria-label (docs/TESTY.md).
 * Kolor oznaczony przez sprzedawcę jako „chwilowo brak” zostaje widoczny, ale nie da się go
 * wybrać: `aria-disabled` (zamiast `disabled`) zostawia próbkę w kolejce klawisza Tab, więc
 * czytnik ekranu odczyta jej nazwę z dopiskiem.
 */
export function Probki({ kolory, wybranyId, naWybor, czyZKontraktem = false }: ProbkiProps) {
  const idEtykiety = useId()
  const wybrany = kolory.find((kolor) => kolor.id === wybranyId)
  const niedostepne = kolory.filter((kolor) => !kolor.dostepny)

  return (
    <div className="probki" role="group" aria-labelledby={idEtykiety}>
      <p className="etykieta" id={idEtykiety}>
        Kolor filamentu: <strong>{wybrany?.nazwa ?? 'wybierz'}</strong>
      </p>
      <div className="probki__rzad">
        {kolory.map((kolor) => {
          const nazwa = kolor.dostepny ? kolor.nazwa : `${kolor.nazwa}, ${BRAK}`
          return (
            <button
              key={kolor.id}
              className="probka"
              type="button"
              title={nazwa}
              aria-label={nazwa}
              aria-pressed={kolor.id === wybranyId}
              aria-disabled={kolor.dostepny ? undefined : true}
              data-testid={czyZKontraktem ? 'probka-koloru' : undefined}
              style={{ '--kolor': kolor.hex } as CSSProperties}
              onClick={() => {
                if (kolor.dostepny) naWybor(kolor.id)
              }}
            >
              <span className="probka__kolo" />
            </button>
          )
        })}
      </div>
      {niedostepne.length > 0 && (
        <p className="probki__brak">
          Chwilowo brak: {niedostepne.map((kolor) => kolor.nazwa).join(', ')}.
        </p>
      )}
    </div>
  )
}
