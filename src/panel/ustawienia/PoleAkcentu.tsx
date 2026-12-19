'use client'

import { FieldDescription, FieldError, FieldLabel, useField } from '@payloadcms/ui'
import type { TextFieldClientComponent } from 'payload'
import { useId } from 'react'

import {
  BIEL,
  MIN_KONTRAST,
  TLO_JASNE,
  TLO_NOCNE,
  TUSZ,
  kontrast,
  ocenAkcent,
  tekstNaAkcencie,
} from '@/lib/sklep/kontrast'
import { akcentWMotywie } from '@/lib/sklep/akcent'
import { AKCENTY, WZOR_HEX } from '@/lib/sklep/stale'
import { komunikatTla } from '@/panel/walidacje'

const liczba = (wartosc: number): string => wartosc.toFixed(2).replace('.', ',')

/**
 * Ocena akcentu: czytelność tekstu na przycisku i — dla własnego koloru — widoczność na tle
 * sklepu w motywie jasnym i nocnym. Ten sam warunek co przy zapisie (`walidujAkcent`).
 */
function ocena(akcent: string): { tekst: string; ostrzezenie: boolean } {
  const wynik = ocenAkcent(akcent)
  const tekst = wynik.tekst
  const kolorTekstu = tekst.kolor === BIEL ? 'biały' : 'ciemny'
  if (!tekst.wystarczajacy) {
    return {
      ostrzezenie: true,
      tekst: `Kontrast tekstu na tym kolorze to ${liczba(tekst.kontrast)}:1 — poniżej minimum ${liczba(MIN_KONTRAST)}:1. Napisy na przyciskach będą słabo czytelne. Wybierz jaśniejszy albo ciemniejszy odcień.`,
    }
  }
  if (wynik.slabeTla.length > 0) {
    return { ostrzezenie: true, tekst: komunikatTla(wynik.slabeTla) }
  }
  const zTuszem = kontrast(akcent, TUSZ)
  const naTekst =
    zTuszem >= MIN_KONTRAST
      ? `Kontrast tekstu na tym kolorze: ${liczba(tekst.kontrast)}:1 (tekst ${kolorTekstu}). Czytelny.`
      : `Kontrast tekstu na tym kolorze: ${liczba(tekst.kontrast)}:1. Sklep użyje na nim białego tekstu zamiast ciemnego.`
  if (wynik.gotowy) return { ostrzezenie: false, tekst: naTekst }
  const [jasne, nocne] = wynik.tla
  return {
    ostrzezenie: false,
    tekst: `${naTekst} Odcina się od tła sklepu: jasnego ${liczba(jasne.kontrast)}:1, nocnego ${liczba(nocne.kontrast)}:1.`,
  }
}

/**
 * Kolor akcentu sklepu: pięć gotowych próbek z docs/KIERUNEK.md albo własny kolor.
 * Pod spodem podgląd przycisku na tle obu motywów i wynik sprawdzenia kontrastu (tekst 4,5:1,
 * własny kolor do tła 3:1).
 */
export const PoleAkcentu: TextFieldClientComponent = ({ field, path, readOnly }) => {
  const idPola = useId()
  const { value, setValue, showError, errorMessage } = useField<string>({ path })
  const wpisany = typeof value === 'string' ? value : ''
  const poprawny = WZOR_HEX.test(wpisany)
  const akcent = poprawny ? wpisany.toUpperCase() : null
  const czyWlasny = akcent !== null && !AKCENTY.some((a) => a.hex.toUpperCase() === akcent)
  const wynik = akcent ? ocena(akcent) : null
  const opisId = `${idPola}-opis`

  return (
    <div className="field-type sklep-akcent">
      <FieldLabel label={field.label} path={path} required={field.required} />
      <div className="sklep-akcent__probki" role="group" aria-label="Gotowe kolory akcentu">
        {AKCENTY.map((a) => {
          const wybrany = akcent === a.hex.toUpperCase()
          return (
            <button
              key={a.hex}
              type="button"
              className="sklep-akcent__probka"
              aria-pressed={wybrany}
              disabled={readOnly}
              onClick={() => setValue(a.hex)}
            >
              <span className="sklep-akcent__kolor" style={{ backgroundColor: a.hex }} />
              <span>{a.nazwa}</span>
            </button>
          )
        })}
      </div>

      <div className="sklep-akcent__wlasny">
        <label htmlFor={`${idPola}-probnik`}>
          Własny kolor
          <input
            id={`${idPola}-probnik`}
            type="color"
            value={akcent ?? AKCENTY[0].hex}
            disabled={readOnly}
            onChange={(e) => setValue(e.target.value.toUpperCase())}
          />
        </label>
        <label htmlFor={`${idPola}-hex`}>
          Zapis #RRGGBB
          <input
            id={`${idPola}-hex`}
            type="text"
            value={wpisany}
            maxLength={7}
            spellCheck={false}
            autoComplete="off"
            aria-invalid={!poprawny}
            aria-describedby={opisId}
            disabled={readOnly}
            onChange={(e) => setValue(e.target.value.trim())}
          />
        </label>
      </div>

      {akcent && (
        <div className="sklep-akcent__tla" aria-label="Podgląd przycisku na tle sklepu">
          {(
            [
              ['Motyw jasny', TLO_JASNE, 'jasny'],
              ['Motyw nocny', TLO_NOCNE, 'nocny'],
            ] as const
          ).map(([nazwa, tlo, motyw]) => {
            // Ten kolor, który zobaczy klient: w nocnym motywie domyślny pomarańcz staje się żółty.
            const wMotywie = akcentWMotywie(akcent, motyw)
            return (
              <figure key={tlo} className="sklep-akcent__tlo" style={{ backgroundColor: tlo }}>
                <span
                  className="sklep-akcent__podglad"
                  style={{ backgroundColor: wMotywie, color: tekstNaAkcencie(wMotywie).kolor }}
                >
                  Dodaj do koszyka
                </span>
                <figcaption style={{ color: tlo === TLO_JASNE ? TUSZ : BIEL }}>{nazwa}</figcaption>
              </figure>
            )
          })}
        </div>
      )}

      <p
        id={opisId}
        className={`sklep-akcent__ocena${wynik?.ostrzezenie || !poprawny ? ' sklep-akcent__ocena--ostrzezenie' : ''}`}
        role="status"
      >
        {wynik
          ? `${czyWlasny ? 'Własny kolor. ' : ''}${wynik.tekst}`
          : 'Podaj kolor w formacie #RRGGBB, np. #FF5B24.'}
      </p>
      <FieldError path={path} showError={showError} message={errorMessage} />
      <FieldDescription description={field.admin?.description} path={path} />
    </div>
  )
}
