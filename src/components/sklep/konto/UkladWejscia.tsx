import type { ReactNode } from 'react'

interface UkladWejsciaProps {
  tytul: string
  wstep: ReactNode
  children: ReactNode
}

/** Logowanie, rejestracja, przypomnienie hasła, wylogowanie: tytuł po lewej, formularz po prawej. */
export function UkladWejscia({ tytul, wstep, children }: UkladWejsciaProps) {
  return (
    <div className="ramka strona">
      <div className="dwudzial wejscie">
        <header>
          <h1 className="strona__tytul">{tytul}</h1>
          <p className="strona__wstep">{wstep}</p>
        </header>
        <div className="wejscie__formularz">{children}</div>
      </div>
    </div>
  )
}
