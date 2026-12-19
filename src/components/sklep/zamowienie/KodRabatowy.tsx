'use client'

import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

import { sprawdzKod, type DaneSprawdzeniaKodu } from '@/lib/kody/klient'

import type { KodWWycenie } from './kodWFormularzu'

/**
 * „Mam kod” w formularzu zamówienia: zwinięte pole kodu na darmową dostawę. Kod sprawdza serwer
 * (`POST /api/kod-rabatowy`); tutaj zostaje tylko informacja, że działa — kwoty w podsumowaniu to
 * podgląd, zamówienie i tak wycenia serwer od nowa. Po zmianie dostawy albo koszyka zastosowany kod
 * jest sprawdzany jeszcze raz (np. kod tylko dla paczkomatu po wyborze kuriera przestaje działać).
 */

interface ArgumentyKodu {
  /** Koszyk do sprawdzenia (id i sekret gościa); `null`, dopóki się wczytuje. */
  koszyk: () => DaneSprawdzeniaKodu['koszyk'] | null
  /** `klucz` wybranej dostawy albo pusty tekst. */
  dostawa: string
  /** Odcisk pozycji koszyka — jego zmiana wymaga ponownego sprawdzenia kodu. */
  kluczPozycji: string
}

export interface StanKoduRabatowego {
  otwarte: boolean
  wpis: string
  /** Kod, który działa (zapis sklepu, wielkie litery) albo `null`. */
  zastosowany: string | null
  /** Działający kod z dostawami, które obejmuje — do cen opcji dostawy; `null` bez kodu. */
  wWycenie: KodWWycenie | null
  blad: string | null
  sprawdzanie: boolean
  otworz: () => void
  zmienWpis: (wpis: string) => void
  zastosuj: () => Promise<void>
  usun: () => void
  /** Serwer odrzucił kod przy składaniu zamówienia: kod wraca do pola z komunikatem. */
  odrzuc: (komunikat: string) => void
}

export function useKodRabatowy({
  koszyk,
  dostawa,
  kluczPozycji,
}: ArgumentyKodu): StanKoduRabatowego {
  const [otwarte, setOtwarte] = useState(false)
  const [wpis, setWpis] = useState('')
  const [zastosowany, setZastosowany] = useState<string | null>(null)
  const [objeteDostawy, setObjeteDostawy] = useState<string[] | null>(null)
  const [blad, setBlad] = useState<string | null>(null)
  const [sprawdzanie, setSprawdzanie] = useState(false)
  /** Dostawa i koszyk, dla których kod był ostatnio sprawdzony. */
  const sprawdzonyDla = useRef('')
  const warunki = `${dostawa}|${kluczPozycji}`

  function odrzuc(komunikat: string, kod?: string | null) {
    setZastosowany(null)
    if (kod) setWpis(kod)
    setOtwarte(true)
    setBlad(komunikat)
  }

  async function sprawdz(kod: string): Promise<void> {
    const dane = koszyk()
    if (!dane) return
    setSprawdzanie(true)
    const wynik = await sprawdzKod({ kod, koszyk: dane, ...(dostawa ? { dostawa } : {}) })
    setSprawdzanie(false)
    sprawdzonyDla.current = warunki
    if (wynik.dziala) {
      setZastosowany(wynik.kod)
      setObjeteDostawy(wynik.dostawy)
      setBlad(null)
      return
    }
    odrzuc(wynik.komunikat, kod)
  }

  useEffect(() => {
    if (!zastosowany || sprawdzanie || sprawdzonyDla.current === warunki) return
    void sprawdz(zastosowany)
    // Ponowne sprawdzenie tylko po zmianie dostawy albo koszyka.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warunki, zastosowany])

  return {
    otwarte,
    wpis,
    zastosowany,
    wWycenie: zastosowany ? { kod: zastosowany, dostawy: objeteDostawy } : null,
    blad,
    sprawdzanie,
    otworz: () => setOtwarte(true),
    zmienWpis: (nowy) => {
      setWpis(nowy)
      if (blad) setBlad(null)
    },
    zastosuj: async () => {
      if (sprawdzanie) return
      if (!wpis.trim()) {
        setBlad('Wpisz kod.')
        return
      }
      await sprawdz(wpis)
    },
    usun: () => {
      setZastosowany(null)
      setWpis('')
      setBlad(null)
    },
    odrzuc: (komunikat) => odrzuc(komunikat, zastosowany),
  }
}

const ID_POLA = 'zamowienie-kod-rabatowy'

export function KodRabatowy({ stan }: { stan: StanKoduRabatowego }) {
  const pole = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (stan.otwarte && !stan.zastosowany) pole.current?.focus()
  }, [stan.otwarte, stan.zastosowany])

  if (stan.zastosowany) {
    return (
      <div className="kod-rabatowy kod-rabatowy--zastosowany" data-testid="kod-zastosowany">
        <p role="status">
          Kod <strong>{stan.zastosowany}</strong>: darmowa dostawa.
        </p>
        <button className="odnosnik odnosnik--dotyk" type="button" onClick={stan.usun}>
          Usuń kod
        </button>
      </div>
    )
  }

  if (!stan.otwarte) {
    return (
      <div className="kod-rabatowy">
        <button
          className="odnosnik odnosnik--dotyk"
          type="button"
          aria-expanded="false"
          onClick={stan.otworz}
        >
          Mam kod na darmową dostawę
        </button>
      </div>
    )
  }

  // Enter w polu kodu zastosowuje kod zamiast wysyłać całe zamówienie.
  const naEnter = (zdarzenie: KeyboardEvent<HTMLInputElement>) => {
    if (zdarzenie.key !== 'Enter') return
    zdarzenie.preventDefault()
    void stan.zastosuj()
  }

  return (
    <div className="kod-rabatowy formularz__pole">
      <label className="formularz__etykieta" htmlFor={ID_POLA}>
        Kod na darmową dostawę
      </label>
      <div className="kod-rabatowy__rzad">
        <input
          ref={pole}
          className="pole-tekst kod-rabatowy__wpis"
          id={ID_POLA}
          name="kodRabatowy"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={40}
          value={stan.wpis}
          aria-invalid={stan.blad ? true : undefined}
          aria-describedby={stan.blad ? `${ID_POLA}-blad` : undefined}
          onChange={(e) => stan.zmienWpis(e.target.value)}
          onKeyDown={naEnter}
        />
        <button
          className="przycisk przycisk--tusz kod-rabatowy__przycisk"
          type="button"
          aria-disabled={stan.sprawdzanie || undefined}
          onClick={() => void stan.zastosuj()}
        >
          {stan.sprawdzanie ? 'Sprawdzam…' : 'Zastosuj'}
        </button>
      </div>
      {stan.blad && (
        <p className="formularz__blad" id={`${ID_POLA}-blad`} role="alert">
          {stan.blad}
        </p>
      )}
    </div>
  )
}
