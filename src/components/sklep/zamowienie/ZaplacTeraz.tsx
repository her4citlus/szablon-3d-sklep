'use client'

import { useRef, useState } from 'react'

import { bezpiecznyAdresPlatnosci, bezpiecznyAdresPotwierdzenia } from '@/lib/sklep/zamowienie'
import { zaplacPonownie } from '@/lib/zamowienie/klient'

import { zapamietajOstatnieZamowienie } from './ostatnieZamowienie'

interface ZaplacTerazProps {
  id: string | number
  /** Token z adresu strony; zalogowany właściciel może go nie mieć. */
  token: string | null
}

const OTWIERAM = 'Otwieram płatność…'
const ZLY_ADRES =
  'Nie udało się bezpiecznie otworzyć strony płatności. Napisz do nas przez stronę Kontakt — pomożemy dokończyć płatność.'

/**
 * „Zapłać teraz” dla zamówienia czekającego na płatność online. Serwer oddaje adres tej samej
 * sesji płatności co przy składaniu zamówienia (nie zakłada drugiej), więc ponowne kliknięcie
 * nie może obciążyć klienta dwa razy.
 */
export function ZaplacTeraz({ id, token }: ZaplacTerazProps) {
  const [wysylanie, setWysylanie] = useState(false)
  const [blad, setBlad] = useState<{ tekst: string; numer: number } | null>(null)
  const wToku = useRef(false)
  const numer = useRef(0)

  function pokazBlad(tekst: string) {
    numer.current += 1
    setBlad({ tekst, numer: numer.current })
  }

  async function zaplac() {
    // Znacznik w refie: podwójne kliknięcie przychodzi przed renderem.
    if (wToku.current) return
    wToku.current = true
    setWysylanie(true)
    setBlad(null)
    const wynik = await zaplacPonownie(id, token)
    if (wynik.rodzaj === 'przekierowanie') {
      const adres = bezpiecznyAdresPlatnosci(wynik.adres, window.location.origin)
      const potwierdzenie = bezpiecznyAdresPotwierdzenia(wynik.zamowienie.adresPotwierdzenia)
      if (adres) {
        if (potwierdzenie) zapamietajOstatnieZamowienie(potwierdzenie)
        window.location.assign(adres)
        return
      }
      pokazBlad(ZLY_ADRES)
    } else if (wynik.rodzaj === 'blad') {
      pokazBlad(wynik.komunikat)
    }
    wToku.current = false
    setWysylanie(false)
  }

  return (
    <>
      <button
        className="przycisk przycisk-glowny"
        type="button"
        data-testid="zaplac-teraz"
        onClick={zaplac}
        aria-disabled={wysylanie || undefined}
      >
        {wysylanie ? OTWIERAM : 'Zapłać teraz'}
      </button>
      {blad && (
        <p className="komunikat komunikat--blad" role="alert" key={blad.numer}>
          {blad.tekst}
        </p>
      )}
    </>
  )
}
