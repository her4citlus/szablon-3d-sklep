import Link from 'next/link'
import type { Payload } from 'payload'

import { checkRole } from '@/access/utilities'
import { formatujCene } from '@/lib/sklep/waluta'
import type { User } from '@/payload-types'

import { pobierzRachunek, type DaneRachunku } from './dane'
import { PrzyciskDruku } from './PrzyciskDruku'

type Props = {
  params?: { segments?: string[] } | Promise<{ segments?: string[] }>
  payload: Payload
  user?: User | null
}

const formatDnia = new Intl.DateTimeFormat('pl-PL', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Europe/Warsaw',
})
const dzien = (iso: string | null): string => (iso ? formatDnia.format(new Date(iso)) : '—')

function Strony({ dane }: { dane: DaneRachunku }) {
  return (
    <div className="sklep-rachunek__strony">
      <div>
        <h2>Sprzedawca</h2>
        <p>{dane.sprzedawca.nazwa ?? '—'}</p>
        {dane.sprzedawca.adres.map((w) => (
          <p key={w}>{w}</p>
        ))}
        {dane.sprzedawca.nip && <p>NIP: {dane.sprzedawca.nip}</p>}
      </div>
      <div>
        <h2>Nabywca</h2>
        <p>{dane.nabywca.nazwa ?? '—'}</p>
        {dane.nabywca.adres.map((w) => (
          <p key={w}>{w}</p>
        ))}
        {dane.nabywca.email && <p>{dane.nabywca.email}</p>}
      </div>
    </div>
  )
}

function Pozycje({ dane }: { dane: DaneRachunku }) {
  return (
    <table className="sklep-rachunek__pozycje">
      <thead>
        <tr>
          <th scope="col">Lp.</th>
          <th scope="col">Nazwa towaru</th>
          <th scope="col">Ilość</th>
          <th scope="col">Cena</th>
          <th scope="col">Wartość</th>
        </tr>
      </thead>
      <tbody>
        {dane.pozycje.map((p, i) => (
          <tr key={p.klucz}>
            <td>{i + 1}</td>
            <td>
              {p.nazwa}
              {p.opis && <span>{p.opis}</span>}
            </td>
            <td>{p.ilosc} szt.</td>
            <td>{formatujCene(p.cenaGrosze)}</td>
            <td>{formatujCene(p.wartoscGrosze)}</td>
          </tr>
        ))}
        {dane.dostawa && (
          <tr>
            <td>{dane.pozycje.length + 1}</td>
            <td>Dostawa: {dane.dostawa.nazwa}</td>
            <td>1 szt.</td>
            <td>{formatujCene(dane.dostawa.kwotaGrosze)}</td>
            <td>{formatujCene(dane.dostawa.kwotaGrosze)}</td>
          </tr>
        )}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row" colSpan={4}>
            Razem do zapłaty
          </th>
          <td>{formatujCene(dane.sumaGrosze)}</td>
        </tr>
      </tfoot>
    </table>
  )
}

function Dokument({ dane }: { dane: DaneRachunku }) {
  return (
    <article className="sklep-rachunek__dokument">
      <header className="sklep-rachunek__naglowek">
        <h1>Rachunek nr {dane.numer}</h1>
        <dl>
          <div>
            <dt>Data wystawienia</dt>
            <dd>{dzien(dane.dataWystawienia)}</dd>
          </div>
          <div>
            <dt>Data sprzedaży</dt>
            <dd>{dzien(dane.dataSprzedazy)}</dd>
          </div>
        </dl>
      </header>
      <Strony dane={dane} />
      <Pozycje dane={dane} />
      <dl className="sklep-rachunek__platnosc">
        <div>
          <dt>Sposób płatności</dt>
          <dd>{dane.sposobPlatnosci}</dd>
        </div>
        <div>
          <dt>Stan płatności</dt>
          <dd>{dane.zaplacono ? 'Zapłacono' : 'Do zapłaty'}</dd>
        </div>
      </dl>
      {dane.bezFirmy && (
        <p className="sklep-rachunek__dopisek">Sprzedaż w ramach działalności nierejestrowanej.</p>
      )}
    </article>
  )
}

function BrakDostepu({ tekst }: { tekst: string }) {
  return (
    <main className="sklep-rachunek sklep-rachunek--brak">
      <p>{tekst}</p>
      <Link href="/admin">Przejdź do panelu</Link>
    </main>
  )
}

/**
 * Rachunek do druku (`/admin/rachunek/:id`): strona bez menu panelu, układ pod wydruk A4.
 * Widok własny Payload nie ma kontroli dostępu, więc rolę sprawdzamy tutaj — gość i klient
 * nie dostają żadnych danych zamówienia.
 */
export async function Rachunek({ params, payload, user }: Props) {
  if (!user || !checkRole(['admin'], user)) {
    return (
      <BrakDostepu tekst="Ta strona jest tylko dla administratora sklepu. Zaloguj się do panelu." />
    )
  }
  const segmenty = (await params)?.segments ?? []
  const dane = await pobierzRachunek(payload, user, segmenty[1])
  if (!dane) return <BrakDostepu tekst="Nie ma takiego zamówienia." />

  return (
    <main className="sklep-rachunek">
      <div className="sklep-rachunek__ekran">
        <div className="sklep-rachunek__akcje">
          <Link href={`/admin/collections/orders/${dane.zamowienieId}`}>← Wróć do zamówienia</Link>
          <PrzyciskDruku />
        </div>
        <p className="sklep-rachunek__zastrzezenie">
          Wzór rachunku, nie porada prawna ani podatkowa. Rachunek wystawiasz na żądanie kupującego;
          zawiera numer, datę wystawienia, dane sprzedawcy i nabywcy, nazwę towaru i kwotę do
          zapłaty (biznes.gov.pl). Ten dopisek nie trafia na wydruk.
        </p>
        {dane.uwagi.length > 0 && (
          <ul className="sklep-rachunek__uwagi" role="status">
            {dane.uwagi.map((u) => (
              <li key={u}>{u}</li>
            ))}
          </ul>
        )}
      </div>
      <Dokument dane={dane} />
    </main>
  )
}
