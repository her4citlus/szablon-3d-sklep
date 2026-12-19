'use client'

import Link from 'next/link'
import { useSyncExternalStore } from 'react'

import { adresOstatniegoZamowienia } from './ostatnieZamowienie'

/** Pamięć karty nie wysyła zdarzeń o zmianach w tej samej karcie: odczyt przy renderze, bez subskrypcji. */
const bezSubskrypcji = () => () => {}

interface PustyKoszykProps {
  /** Ostatni komunikat z próby zamówienia (np. „koszyk został już zamówiony”), jeśli był. */
  komunikat?: string | null
}

/**
 * Stan pusty strony zamówienia: nie ma czego zamawiać, więc prowadzimy do sklepu.
 * Po powrocie „wstecz” po złożeniu zamówienia (ze strony płatności albo z potwierdzenia przelewu)
 * koszyk jest już zamówiony (pusty) — wtedy pokazujemy drogę do zamówienia złożonego w tej karcie,
 * żeby klient nie budował koszyka od nowa.
 */
export function PustyKoszyk({ komunikat }: PustyKoszykProps) {
  // Pamięć karty istnieje tylko w przeglądarce: na serwerze i przy hydracji `null` (bez różnic
  // z HTML-em z serwera), w przeglądarce odczyt z pamięci karty.
  const ostatnie = useSyncExternalStore(bezSubskrypcji, adresOstatniegoZamowienia, () => null)

  return (
    <div className="pusty zamowienie__pusty">
      {komunikat && (
        <p className="komunikat komunikat--blad zamowienie__pusty-komunikat" role="alert">
          {komunikat}
        </p>
      )}
      <h2 className="pusty__tytul">Koszyk jest pusty</h2>
      {ostatnie ? (
        <>
          <p className="pusty__tekst">
            Zamówienie z tego koszyka zostało już złożone. Jego stan i płatność sprawdzisz na
            stronie zamówienia.
          </p>
          <Link className="przycisk przycisk--tusz" href={ostatnie}>
            Zobacz zamówienie
          </Link>
          <Link className="odnosnik" href="/sklep">
            Przejdź do sklepu
          </Link>
        </>
      ) : (
        <>
          <p className="pusty__tekst">
            Dodaj coś do koszyka, a formularz zamówienia pojawi się tutaj.
          </p>
          <Link className="przycisk przycisk--tusz" href="/sklep">
            Przejdź do sklepu
          </Link>
        </>
      )}
    </div>
  )
}
