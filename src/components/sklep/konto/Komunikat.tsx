import type { Ref } from 'react'

interface KomunikatProps {
  blad?: string | null
  sukces?: string | null
  /**
   * Gdy formularz znika po sukcesie (np. wylogowanie), strona przenosi fokus na potwierdzenie:
   * z tym refem akapit potwierdzenia dostaje `tabIndex={-1}` i da się na nim ustawić fokus.
   */
  refPotwierdzenia?: Ref<HTMLParagraphElement>
}

/**
 * Komunikat po wysłaniu formularza.
 *
 * Błąd ma `role="alert"` i jest wstawiany razem z treścią (alert czytniki ogłaszają od razu).
 * Potwierdzenie idzie do regionu `role="status"`, który istnieje cały czas — czytniki ekranu
 * ogłaszają tylko zmianę treści regionu, który już był w drzewie. Pusty region jest ukryty klasą
 * `vh` (pozycja absolutna), więc nie zajmuje wiersza siatki formularza i nie robi dziury w układzie.
 * Komponent musi stać w tym samym miejscu drzewa przez cały czas życia formularza.
 */
export function Komunikat({ blad, sukces, refPotwierdzenia }: KomunikatProps) {
  const potwierdzenie = blad ? '' : (sukces ?? '')
  return (
    <>
      {blad && (
        <p className="komunikat komunikat--blad" role="alert">
          {blad}
        </p>
      )}
      <p
        className={potwierdzenie ? 'komunikat' : 'vh'}
        role="status"
        ref={refPotwierdzenia}
        tabIndex={refPotwierdzenia ? -1 : undefined}
      >
        {potwierdzenie}
      </p>
    </>
  )
}

/** Wspólne reguły pól. */
export const WZOR_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Czy to inny adres w rozumieniu serwera (`kluczEmail`: bez spacji na brzegach, bez wielkości liter). */
export const innyEmail = (a: string, b: string): boolean =>
  a.trim().toLowerCase() !== b.trim().toLowerCase()
