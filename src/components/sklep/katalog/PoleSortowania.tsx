'use client'

import { ChevronDown } from 'lucide-react'

import { Ikona } from '@/components/sklep/Ikona'
import type { Sortowanie } from '@/lib/sklep/typy'

interface PoleSortowaniaProps {
  sortowania: { wartosc: Sortowanie; nazwa: string }[]
  wybrane: Sortowanie
}

/**
 * Lista sortowania w formularzu katalogu (metoda GET). Z JavaScriptem zmiana od razu wysyła
 * formularz; bez niego wystarczy przycisk szukania obok — adres zawsze niesie cały wybór.
 */
export function PoleSortowania({ sortowania, wybrane }: PoleSortowaniaProps) {
  return (
    <div className="pole-wybor">
      <label className="vh" htmlFor="sortuj">
        Sortowanie
      </label>
      <select
        className="pole-tekst"
        id="sortuj"
        name="sortuj"
        defaultValue={wybrane}
        onChange={(zdarzenie) => zdarzenie.target.form?.requestSubmit()}
      >
        {sortowania.map((sortowanie) => (
          <option key={sortowanie.wartosc} value={sortowanie.wartosc}>
            {sortowanie.nazwa}
          </option>
        ))}
      </select>
      <Ikona znak={ChevronDown} mala />
    </div>
  )
}
