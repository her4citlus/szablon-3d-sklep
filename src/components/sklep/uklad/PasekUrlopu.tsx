'use client'

import { zdanieOPowrocie, type Urlop } from '@/lib/sklep/urlop'

import { useStanUrlopu } from './stanUrlopu'

interface PasekUrlopuProps {
  urlop: Urlop | null
  /** Dzień renderu na serwerze („RRRR-MM-DD”, czas polski). */
  dzis: string
}

/** Pasek na górze każdej strony, gdy sprzedawca włączył przerwę (Ustawienia sklepu → Przerwa). */
export function PasekUrlopu({ urlop, dzis }: PasekUrlopuProps) {
  const stan = useStanUrlopu(urlop, dzis)
  if (!stan) return null
  const powrot = zdanieOPowrocie(stan)
  return (
    <aside className="pasek-urlopu" aria-label="Przerwa w sklepie" data-testid="pasek-urlopu">
      <p className="ramka pasek-urlopu__tresc">
        <strong>{stan.komunikat}</strong>
        {powrot && <span> {powrot}</span>}
        {stan.bezZamowien && <span> Zamówienia przyjmiemy po powrocie.</span>}
      </p>
    </aside>
  )
}
