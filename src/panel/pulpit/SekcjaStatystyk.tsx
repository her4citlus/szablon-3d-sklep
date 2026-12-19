import type { Payload } from 'payload'

import { formatujCene } from '@/lib/sklep/waluta'

import {
  pobierzStatystyki,
  type PrzychodMiesiaca,
  type SprzedazPozycji,
  type StatystykiOkresu,
} from './statystyki'

function Najlepsze({ tytul, pozycje }: { tytul: string; pozycje: SprzedazPozycji[] }) {
  return (
    <div className="sklep-statystyki__lista">
      <h4>{tytul}</h4>
      {pozycje.length === 0 ? (
        <p className="sklep-pulpit__opis">Brak sprzedaży.</p>
      ) : (
        <ol>
          {pozycje.map((p) => (
            <li key={p.klucz}>
              <span>{p.nazwa}</span>
              <strong>{p.sztuk} szt.</strong>
              <span>{formatujCene(p.kwotaGrosze)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function Okres({ okres }: { okres: StatystykiOkresu }) {
  return (
    <div className="sklep-statystyki__okres">
      <h3>Ostatnie {okres.dni} dni</h3>
      <Najlepsze tytul="Produkty" pozycje={okres.produkty} />
      <Najlepsze tytul="Kolory filamentu" pozycje={okres.kolory} />
    </div>
  )
}

function Miesiace({ miesiace }: { miesiace: PrzychodMiesiaca[] }) {
  const najwiecej = Math.max(1, ...miesiace.map((m) => m.kwotaGrosze))
  return (
    <div className="sklep-statystyki__miesiace">
      <h3>Przychód miesiąc do miesiąca</h3>
      <table className="sklep-slupki">
        <thead>
          <tr>
            <th scope="col">Miesiąc</th>
            <th scope="col">
              <span className="visually-hidden">Wykres</span>
            </th>
            <th scope="col" className="sklep-slupki__liczba">
              Przychód
            </th>
            <th scope="col" className="sklep-slupki__liczba">
              Zamówień
            </th>
          </tr>
        </thead>
        <tbody>
          {miesiace.map((m) => (
            <tr key={`${m.rok}-${m.miesiac}`}>
              <th scope="row">{m.etykieta}</th>
              <td className="sklep-slupki__slupek" aria-hidden="true">
                <span style={{ inlineSize: `${(m.kwotaGrosze / najwiecej) * 100}%` }} />
              </td>
              <td className="sklep-slupki__liczba">{formatujCene(m.kwotaGrosze)}</td>
              <td className="sklep-slupki__liczba">{m.zamowien}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Statystyki sprzedaży na pulpicie. Pulpit sprawdził już, że użytkownik jest administratorem. */
export async function SekcjaStatystyk({ payload }: { payload: Payload }) {
  const statystyki = await pobierzStatystyki(payload)
  return (
    <section className="sklep-pulpit__sekcja sklep-statystyki" aria-labelledby="pulpit-statystyki">
      <h2 id="pulpit-statystyki">Co się sprzedaje</h2>
      <p className="sklep-pulpit__opis">
        Tylko opłacone zamówienia, według dnia opłacenia. Kwoty produktów bez dostawy, przychód
        miesięczny razem z dostawą.
        {statystyki.obciete ? ' Zamówień jest bardzo dużo: najstarsze nie weszły do sum.' : ''}
      </p>
      <div className="sklep-statystyki__okresy">
        {statystyki.okresy.map((o) => (
          <Okres key={o.dni} okres={o} />
        ))}
      </div>
      <Miesiace miesiace={statystyki.miesiace} />
    </section>
  )
}
