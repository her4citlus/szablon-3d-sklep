import type { ReactNode } from 'react'
import type { UseFormRegisterReturn } from 'react-hook-form'

export interface OpcjaWyboru {
  wartosc: string
  nazwa: string
  dopisek?: string
  /** Treść z prawej strony, np. cena dostawy (z przekreśloną starą ceną po kodzie). */
  bok?: ReactNode
}

interface GrupaWyboruProps {
  id: string
  tytul: string
  opcje: OpcjaWyboru[]
  rejestracja: UseFormRegisterReturn
  blad?: string
  /** Treść pod listą, np. pole kodu punktu odbioru. */
  children?: ReactNode
}

/**
 * Jedna decyzja z kilku (dostawa, płatność): natywne pola radio w wierszach z opisem.
 * Wymaganie wyboru: natywny atrybut `required` (radio nie obsługuje `aria-required`); formularz ma
 * `noValidate`, więc sprawdza je walidacja formularza. Strona zamówienia nie pokazuje formularza
 * z pustą listą opcji (`src/app/(app)/zamowienie/page.tsx`).
 */
export function GrupaWyboru({ id, tytul, opcje, rejestracja, blad, children }: GrupaWyboruProps) {
  const idBledu = `${id}-blad`
  return (
    <fieldset className="zamowienie__sekcja">
      <legend>
        <h2 className="zamowienie__naglowek">{tytul}</h2>
      </legend>
      <div className="wybor">
        {opcje.map((opcja) => (
          <label className="wybor__opcja" key={opcja.wartosc}>
            {/* eslint-disable-next-line jsx-a11y/role-supports-aria-props -- celowo na polu: formularz ma `noValidate`, a czytniki ogłaszają błąd przy polu z fokusem. */}
            <input
              className="wybor__znak"
              type="radio"
              value={opcja.wartosc}
              required
              aria-invalid={blad ? true : undefined}
              // Opis błędu tylko na polach: przy wejściu do grupy czytnik i tak czyta pole z fokusem.
              aria-describedby={blad ? idBledu : undefined}
              {...rejestracja}
            />
            <span className="wybor__opis">
              <span className="wybor__nazwa">{opcja.nazwa}</span>
              {opcja.dopisek && <span className="wybor__dopisek">{opcja.dopisek}</span>}
            </span>
            {opcja.bok && <span className="wybor__bok cena">{opcja.bok}</span>}
          </label>
        ))}
      </div>
      {blad && (
        <p className="formularz__blad" id={idBledu}>
          {blad}
        </p>
      )}
      {children}
    </fieldset>
  )
}
