'use client'

import { FieldDescription, FieldError, FieldLabel, useField } from '@payloadcms/ui'
import type { NumberFieldClientComponent } from 'payload'
import { useCallback, useEffect, useRef, useState } from 'react'

import { ZNACZNIK_BLEDNEJ_KWOTY, czytajKwote, kwotaDoPola, walidujGrosze } from './kwota'

/**
 * Pole kwoty w panelu: sprzedawca wpisuje złote („49,50”, „49.50”, „1 249,00”), w bazie zostają
 * grosze. Zapis niejednoznaczny albo błędny: pod polem pojawia się komunikat, a wartością pola staje
 * się `ZNACZNIK_BLEDNEJ_KWOTY` zamiast poprzedniej albo pośredniej kwoty. Widok dokumentu Payload
 * nie waliduje formularza w przeglądarce przed zapisem, więc dopiero znacznik blokuje zapis: serwer
 * odrzuca go z komunikatem przy tym polu (`walidujGrosze`, `tekstZamiastKwoty`). Gdy dokument nie
 * miał innych zmian, znacznik nie oznacza go jako zmienionego — przycisk zapisu zostaje nieaktywny.
 */
export const PoleKwoty: NumberFieldClientComponent = ({ field, path, readOnly }) => {
  const wymagane = Boolean(field.required)
  const [tekst, setTekst] = useState<string | null>(null)
  const [blad, setBlad] = useState<string | null>(null)
  const [dotknieto, setDotknieto] = useState(false)
  const edytuje = useRef(false)

  // Kwota, której nie da się odczytać, blokuje zapis dokumentu (walidacja formularza panelu).
  const waliduj = useCallback(
    (wartosc: unknown) => blad ?? walidujGrosze(wartosc, { required: wymagane }),
    [blad, wymagane],
  )
  const { value, setValue, showError } = useField<number | string | null>({
    path,
    validate: waliduj,
  })

  // Wartość zmieniona z zewnątrz (zapis, przeliczenie ceny wariantu) — pokazujemy ją, jeśli
  // sprzedawca akurat nie pisze w tym polu.
  useEffect(() => {
    if (edytuje.current) return
    setTekst(null)
    setBlad(null)
  }, [value])

  const pokazany = tekst ?? kwotaDoPola(typeof value === 'number' ? value : null)
  const idPola = `field-${path.replace(/\./g, '__')}`
  const idBledu = `${idPola}-blad`
  const tylkoOdczyt = Boolean(readOnly || field.admin?.readOnly)

  const zmien = (nowy: string) => {
    edytuje.current = true
    setTekst(nowy)
    const wynik = czytajKwote(nowy)
    if (!wynik.ok) {
      setBlad(wynik.blad)
      // `true`: bez oznaczania dokumentu jako zmienionego (błędna kwota to nie zmiana do zapisania).
      if (value !== ZNACZNIK_BLEDNEJ_KWOTY) setValue(ZNACZNIK_BLEDNEJ_KWOTY, true)
      return
    }
    setBlad(null)
    if (wynik.grosze !== (value ?? null)) setValue(wynik.grosze)
  }

  const opusc = () => {
    edytuje.current = false
    setDotknieto(true)
    // Poprawny zapis wraca w jednej postaci („49.5” → „49,50”); błędny zostaje, żeby go poprawić.
    if (blad === null) setTekst(null)
  }

  const pokazBlad = blad !== null && (dotknieto || showError)

  return (
    <div className={`field-type number sklep-kwota${pokazBlad ? ' error' : ''}`}>
      <FieldLabel htmlFor={idPola} label={field.label} path={path} required={wymagane} />
      <div className="field-type__wrap">
        {!pokazBlad && <FieldError path={path} showError={showError} />}
        <div className="sklep-kwota__wiersz">
          <input
            id={idPola}
            name={path}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            placeholder="0,00"
            value={pokazany}
            disabled={tylkoOdczyt}
            aria-invalid={pokazBlad}
            aria-describedby={pokazBlad ? idBledu : undefined}
            onChange={(e) => zmien(e.target.value)}
            onBlur={opusc}
          />
          <span className="sklep-kwota__waluta" aria-hidden="true">
            zł
          </span>
        </div>
        {pokazBlad && (
          <p id={idBledu} className="sklep-kwota__blad" role="alert">
            {blad}
          </p>
        )}
        <FieldDescription description={field.admin?.description} path={path} />
      </div>
    </div>
  )
}
