'use client'

import { useId, useRef, useState, type FormEvent } from 'react'

import { Komunikat } from '@/components/sklep/konto/Komunikat'
import { wyslijOpinie } from '@/lib/opinie/klient'
import {
  MAKS_DLUGOSC_PODPISU,
  MAKS_DLUGOSC_TRESCI,
  MAKS_OCENA,
  liczbaZnakow,
  sprawdzOpinie,
  type BledyOpinii,
} from '@/lib/opinie/walidacja'
import type { IdDokumentu } from '@/lib/zamowienie/typy'

interface FormularzOpiniiProps {
  zamowienieId: IdDokumentu
  produktId: IdDokumentu
  nazwa: string
  /** Token z adresu strony zamówienia; zalogowany właściciel może go nie mieć. */
  token: string | null
  podpisDomyslny: string
}

const OPISY_OCEN: Record<number, string> = {
  1: 'słabo',
  2: 'tak sobie',
  3: 'dobrze',
  4: 'bardzo dobrze',
  5: 'świetnie',
}
const OCENY = Array.from({ length: MAKS_OCENA }, (_, i) => i + 1)
const DZIEKUJEMY = 'Dziękujemy! Opinia pokaże się na stronie produktu, gdy sklep ją zatwierdzi.'

/** Formularz opinii o jednym produkcie z wysłanego zamówienia. Ostatecznie sprawdza serwer. */
export function FormularzOpinii({
  zamowienieId,
  produktId,
  nazwa,
  token,
  podpisDomyslny,
}: FormularzOpiniiProps) {
  const id = useId()
  const [ocena, setOcena] = useState<number | null>(null)
  const [podglad, setPodglad] = useState<number | null>(null)
  const [tresc, setTresc] = useState('')
  const [podpis, setPodpis] = useState(podpisDomyslny)
  const [bledy, setBledy] = useState<BledyOpinii>({})
  const [blad, setBlad] = useState<string | null>(null)
  const [wysylanie, setWysylanie] = useState(false)
  const [zapisano, setZapisano] = useState(false)
  const wToku = useRef(false)
  const potwierdzenie = useRef<HTMLParagraphElement>(null)

  async function wyslij(zdarzenie: FormEvent<HTMLFormElement>) {
    zdarzenie.preventDefault()
    if (wToku.current) return
    const dane = { ocena, tresc, podpis }
    const sprawdzenie = sprawdzOpinie(dane)
    if (!sprawdzenie.ok) {
      setBledy(sprawdzenie.bledy)
      setBlad('Popraw zaznaczone pola.')
      return
    }
    wToku.current = true
    setWysylanie(true)
    setBledy({})
    setBlad(null)
    const wynik = await wyslijOpinie(zamowienieId, {
      token,
      produkt: produktId,
      ...sprawdzenie.dane,
    })
    wToku.current = false
    setWysylanie(false)
    if (wynik.rodzaj === 'zapisano') {
      setZapisano(true)
      requestAnimationFrame(() => potwierdzenie.current?.focus())
    } else if (wynik.rodzaj === 'bledy') {
      setBledy(wynik.bledy)
      setBlad(wynik.komunikat)
    } else {
      setBlad(wynik.komunikat)
    }
  }

  if (zapisano) {
    return (
      <p className="komunikat" role="status" tabIndex={-1} ref={potwierdzenie}>
        {DZIEKUJEMY}
      </p>
    )
  }

  const pokazana = podglad ?? ocena ?? 0
  const znakow = liczbaZnakow(tresc)
  const idTresci = `${id}-tresc`
  const idPodpisu = `${id}-podpis`

  return (
    <form className="formularz opinia-formularz" noValidate onSubmit={wyslij}>
      <fieldset
        className="ocena-wybor"
        aria-describedby={bledy.ocena ? `${id}-ocena-blad` : undefined}
      >
        <legend className="formularz__etykieta">{`Twoja ocena: ${nazwa}`}</legend>
        <div className="ocena-wybor__gwiazdki" onMouseLeave={() => setPodglad(null)}>
          {OCENY.map((n) => (
            <label
              key={n}
              className={`ocena-wybor__gwiazdka${n <= pokazana ? ' ocena-wybor__gwiazdka--pelna' : ''}`}
              onMouseEnter={() => setPodglad(n)}
            >
              {/* eslint-disable-next-line jsx-a11y/role-supports-aria-props -- celowo na polu: formularz ma `noValidate`, a czytniki ogłaszają błąd przy polu z fokusem. */}
              <input
                className="ocena-wybor__pole"
                type="radio"
                name={`${id}-ocena`}
                value={n}
                checked={ocena === n}
                onChange={() => setOcena(n)}
                aria-invalid={bledy.ocena ? true : undefined}
              />
              <span aria-hidden="true">★</span>
              <span className="vh">{`${n} na ${MAKS_OCENA} — ${OPISY_OCEN[n]}`}</span>
            </label>
          ))}
          <span className="ocena-wybor__opis" aria-hidden="true">
            {pokazana > 0 ? OPISY_OCEN[pokazana] : ''}
          </span>
        </div>
        {bledy.ocena && (
          <p className="formularz__blad" id={`${id}-ocena-blad`}>
            {bledy.ocena}
          </p>
        )}
      </fieldset>

      <div className="formularz__pole">
        <label className="formularz__etykieta" htmlFor={idTresci}>
          Opinia
        </label>
        <textarea
          className="pole-tekst"
          id={idTresci}
          rows={4}
          value={tresc}
          onChange={(e) => setTresc(e.target.value)}
          aria-invalid={bledy.tresc ? true : undefined}
          aria-describedby={bledy.tresc ? `${idTresci}-blad` : `${idTresci}-podpowiedz`}
        />
        {bledy.tresc ? (
          <p className="formularz__blad" id={`${idTresci}-blad`}>
            {bledy.tresc}
          </p>
        ) : (
          <p className="formularz__podpowiedz" id={`${idTresci}-podpowiedz`}>
            {`Jak się sprawdza, jakość druku, dopasowanie. ${znakow}/${MAKS_DLUGOSC_TRESCI} znaków.`}
          </p>
        )}
      </div>

      <div className="formularz__pole">
        <label className="formularz__etykieta" htmlFor={idPodpisu}>
          Podpis
        </label>
        <input
          className="pole-tekst"
          id={idPodpisu}
          type="text"
          autoComplete="given-name"
          maxLength={MAKS_DLUGOSC_PODPISU}
          value={podpis}
          onChange={(e) => setPodpis(e.target.value)}
          aria-invalid={bledy.podpis ? true : undefined}
          aria-describedby={bledy.podpis ? `${idPodpisu}-blad` : `${idPodpisu}-podpowiedz`}
        />
        {bledy.podpis ? (
          <p className="formularz__blad" id={`${idPodpisu}-blad`}>
            {bledy.podpis}
          </p>
        ) : (
          <p className="formularz__podpowiedz" id={`${idPodpisu}-podpowiedz`}>
            Widoczny przy opinii. Samo imię albo imię i pierwsza litera nazwiska, np. „Anna K.”.
          </p>
        )}
      </div>

      <Komunikat blad={blad} />

      <div className="formularz__akcje">
        <button
          className="przycisk przycisk-glowny"
          type="submit"
          aria-disabled={wysylanie || undefined}
          data-testid={`wyslij-opinie-${produktId}`}
        >
          {wysylanie ? 'Wysyłam…' : 'Wyślij opinię'}
        </button>
      </div>
    </form>
  )
}
