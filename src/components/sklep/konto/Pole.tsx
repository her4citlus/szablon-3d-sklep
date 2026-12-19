import type { InputHTMLAttributes, ReactNode } from 'react'
import type { UseFormRegisterReturn } from 'react-hook-form'

interface PoleProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'name' | 'className'> {
  id: string
  etykieta: string
  rejestracja: UseFormRegisterReturn
  blad?: string
  podpowiedz?: ReactNode
  opcjonalne?: boolean
  /**
   * Pole wymagane: `aria-required="true"` dla czytników ekranu. Formularze mają `noValidate`,
   * więc wymaganie sprawdza walidacja formularza, a nie przeglądarka.
   */
  wymagane?: boolean
}

/** Zdanie na początek formularza: wymagane jest wszystko, co nie ma dopisku „(opcjonalnie)”. */
export const ZDANIE_O_WYMAGANYCH =
  'Wszystkie pola są wymagane, chyba że oznaczono je jako opcjonalne.'

/** Etykieta, pole tekstowe i błąd albo podpowiedź, powiązane przez aria-describedby. */
export function Pole({
  id,
  etykieta,
  rejestracja,
  blad,
  podpowiedz,
  opcjonalne = false,
  wymagane = false,
  ...atrybuty
}: PoleProps) {
  const idBledu = `${id}-blad`
  const idPodpowiedzi = `${id}-podpowiedz`
  // Przy błędzie pokazujemy tylko błąd — podpowiedź pod nim byłaby powtórzeniem.
  const pokazPodpowiedz = Boolean(podpowiedz) && !blad
  const opis = pokazPodpowiedz ? idPodpowiedzi : blad ? idBledu : undefined

  return (
    <div className="formularz__pole">
      <label className="formularz__etykieta" htmlFor={id}>
        {etykieta}
        {opcjonalne && <span className="formularz__opcjonalne"> (opcjonalnie)</span>}
      </label>
      <input
        className="pole-tekst"
        id={id}
        aria-invalid={blad ? true : undefined}
        aria-required={wymagane || undefined}
        aria-describedby={opis}
        {...atrybuty}
        {...rejestracja}
      />
      {pokazPodpowiedz && (
        <p className="formularz__podpowiedz" id={idPodpowiedzi}>
          {podpowiedz}
        </p>
      )}
      {blad && (
        <p className="formularz__blad" id={idBledu}>
          {blad}
        </p>
      )}
    </div>
  )
}
