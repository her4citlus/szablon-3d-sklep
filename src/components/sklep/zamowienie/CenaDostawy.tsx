import { formatujCene } from '@/lib/sklep/waluta'

import type { CenaOpcjiDostawy, PowodBezplatnejDostawy } from './kodWFormularzu'

const POWODY: Record<PowodBezplatnejDostawy, string> = {
  prog: 'darmowa dostawa od progu wartości zamówienia',
  kod: 'darmowa dostawa z kodem',
}

/**
 * Cena przy opcji dostawy. Wyzerowana przez próg albo kod: „0,00 zł” z przekreśloną starą ceną.
 * Przekreślenie nie jest jedynym sygnałem — czytnik ekranu słyszy „0,00 zł, zamiast 16,99 zł,
 * darmowa dostawa z kodem”, a samą przekreśloną kwotę pomija.
 */
export function CenaDostawy({ cena }: { cena: CenaOpcjiDostawy }) {
  if (cena.cenaPrzedGrosze === null || cena.powod === null) {
    return <>{cena.cenaGrosze === 0 ? 'bezpłatnie' : formatujCene(cena.cenaGrosze)}</>
  }
  const przed = formatujCene(cena.cenaPrzedGrosze)
  return (
    <span className="cena-dostawy" data-testid="cena-dostawy-wyzerowana">
      <s className="cena-dostawy__przed" aria-hidden="true">
        {przed}
      </s>
      <span>
        {formatujCene(cena.cenaGrosze)}
        <span className="vh">
          , zamiast {przed}, {POWODY[cena.powod]}
        </span>
      </span>
    </span>
  )
}
