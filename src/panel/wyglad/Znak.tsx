import type { Payload } from 'payload'

import { pobierzMarke } from './marka'

type Props = {
  payload: Payload
}

/** Logo na ekranie logowania: grafika z ustawień sklepu, a gdy jej nie ma — nazwa sklepu. */
export async function LogoPanelu({ payload }: Props) {
  const marka = await pobierzMarke(payload)
  return (
    <div className="sklep-logo">
      {marka.logo ? (
        // Plik z kolekcji mediów; `next/image` nie jest tu potrzebny (jedna mała grafika).
        // eslint-disable-next-line @next/next/no-img-element
        <img className="sklep-logo__grafika" src={marka.logo.url} alt={marka.logo.alt} />
      ) : (
        <span className="sklep-logo__nazwa">{marka.nazwa}</span>
      )}
      <span className="sklep-logo__podpis">Panel sprzedawcy</span>
    </div>
  )
}

/** Znak w rogu menu: logo albo pierwsza litera nazwy sklepu. */
export async function IkonaPanelu({ payload }: Props) {
  const marka = await pobierzMarke(payload)
  if (marka.logo) {
    return (
      // Plik z kolekcji mediów; `next/image` nie jest tu potrzebny (jedna mała grafika w menu).
      // eslint-disable-next-line @next/next/no-img-element
      <img className="sklep-ikona sklep-ikona--grafika" src={marka.logo.url} alt={marka.nazwa} />
    )
  }
  const litera = Array.from(marka.nazwa.trim())[0]?.toLocaleUpperCase('pl') ?? 'S'
  return (
    <span className="sklep-ikona" role="img" aria-label={marka.nazwa}>
      {litera}
    </span>
  )
}
