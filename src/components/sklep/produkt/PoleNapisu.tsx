import Link from 'next/link'
import { useId } from 'react'
import type { Ref } from 'react'

import { dlugoscNapisu, normalizujNapis } from '@/lib/sklep/napis'
import type { UstawieniaNapisu } from '@/lib/sklep/napis'
import { formatujCene } from '@/lib/sklep/waluta'

interface PoleNapisuProps {
  ustawienia: UstawieniaNapisu
  wartosc: string
  /** Komunikat przy polu albo null; pole dostaje wtedy `aria-invalid`. */
  blad: string | null
  naZmiane: (wartosc: string) => void
  ref?: Ref<HTMLInputElement>
}

/**
 * Własny napis na stronie produktu: etykieta ze sprzedawcy, licznik znaków i dopłata pod polem,
 * błąd powiązany przez `aria-describedby`. Napis jest tylko tekstem — React go escapuje.
 * Bez `maxLength`: przeglądarka liczy emoji jako dwa znaki, a limit sprawdza `sprawdzNapis`.
 */
export function PoleNapisu({ ustawienia, wartosc, blad, naZmiane, ref }: PoleNapisuProps) {
  const id = useId()
  const idOpisu = `${id}-opis`
  const idBledu = `${id}-blad`
  const znakow = dlugoscNapisu(normalizujNapis(wartosc) ?? '')
  const doplata =
    ustawienia.doplataGrosze > 0
      ? ` Dopłata ${formatujCene(ustawienia.doplataGrosze)} za sztukę z napisem.`
      : ''

  return (
    <div className="pole formularz__pole">
      <label className="formularz__etykieta" htmlFor={id}>
        {ustawienia.etykieta}
        {!ustawienia.wymagany && <span className="formularz__opcjonalne"> (opcjonalnie)</span>}
      </label>
      <input
        ref={ref}
        className="pole-tekst"
        id={id}
        type="text"
        value={wartosc}
        autoComplete="off"
        spellCheck={false}
        data-testid="pole-napisu"
        aria-required={ustawienia.wymagany || undefined}
        aria-invalid={blad ? true : undefined}
        aria-describedby={blad ? `${idBledu} ${idOpisu}` : idOpisu}
        onChange={(zdarzenie) => naZmiane(zdarzenie.target.value)}
      />
      <p className="formularz__podpowiedz" id={idOpisu}>
        {znakow} z {ustawienia.limit} znaków.{doplata} Rzecz z napisem robimy według Twoich wskazań,
        więc prawo odstąpienia od umowy może jej nie dotyczyć —{' '}
        <Link className="odnosnik" href="/zwroty#wlasny-napis">
          zobacz zasady zwrotów
        </Link>
        .
      </p>
      {blad && (
        <p className="formularz__blad" id={idBledu}>
          {blad}
        </p>
      )}
    </div>
  )
}
