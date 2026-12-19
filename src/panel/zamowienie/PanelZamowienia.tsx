import type { Payload } from 'payload'

import { checkRole } from '@/access/utilities'
import { ktoIZrodlo } from '@/collections/Zamowienia/historia'
import { adresSledzenia } from '@/lib/sklep/sledzenie'
import { formatujCene } from '@/lib/sklep/waluta'
import {
  dozwolonePrzejscia,
  ETYKIETY_STATUSU,
  czyStatusZamowienia,
  type StatusZamowienia,
} from '@/lib/zamowienie/statusy'
import { ETYKIETY_DOSTAWCY, formatujDate } from '@/panel/etykiety'
import { OdnosnikRachunku } from '@/panel/rachunek/OdnosnikRachunku'
import type { Order, User } from '@/payload-types'

import { AkcjeZamowienia } from './AkcjeZamowienia'
import { NapisPozycji } from './NapisPozycji'
import { OpisKodu } from './OpisKodu'
import { ObiecanaWysylka } from './ObiecanaWysylka'

type Props = {
  id?: number | string
  payload: Payload
  user?: User | null
}

/** Co sprzedawca ma teraz zrobić — jedno zdanie pod nagłówkiem. */
function podpowiedz(status: StatusZamowienia, czyPrzelew: boolean): string {
  switch (status) {
    case 'oczekuje-na-platnosc':
      return czyPrzelew
        ? 'Sprawdź konto. Gdy zobaczysz wpłatę z tym numerem w tytule, oznacz zamówienie jako opłacone.'
        : 'Klient płaci online. Zamówienie samo zmieni stan, gdy operator potwierdzi wpłatę.'
    case 'oplacone':
      return 'Zamówienie jest opłacone. Możesz zaczynać druk.'
    case 'w-druku':
      return 'Po spakowaniu paczki oznacz zamówienie jako wysłane — klient dostanie e-mail.'
    case 'wyslane':
      return 'Zamówienie zostało wysłane. Nic więcej nie trzeba robić.'
    case 'anulowane':
      return 'Zamówienie jest anulowane. Przywrócić można tylko zamówienie anulowane automatycznie, jeśli wpłata dotarła po terminie.'
  }
}

const etykietaStanu = (stan: unknown): string =>
  czyStatusZamowienia(stan) ? ETYKIETY_STATUSU[stan] : 'nowe'

function Pozycje({ pozycje }: { pozycje: NonNullable<Order['items']> }) {
  return (
    // Na wąskim ekranie tabela przewija się w bok; obszar ma fokus, żeby dało się ją przewinąć
    // klawiaturą (WCAG 2.1.1), i nazwę dla czytnika.
    <div
      className="sklep-tabela-przewijana"
      role="region"
      aria-label="Pozycje zamówienia"
      tabIndex={0}
    >
      <table className="sklep-tabela">
        <thead>
          <tr>
            <th scope="col">Produkt</th>
            <th scope="col">Kolor</th>
            <th scope="col">Rozmiar</th>
            <th scope="col" className="sklep-tabela__liczba">
              Sztuk
            </th>
            <th scope="col" className="sklep-tabela__liczba">
              Cena
            </th>
            <th scope="col" className="sklep-tabela__liczba">
              Wartość
            </th>
          </tr>
        </thead>
        <tbody>
          {pozycje.map((p, i) => (
            <tr key={p.id ?? i}>
              <th scope="row">
                {p.nazwa ?? 'Produkt'}
                <NapisPozycji napis={p.napis} />
              </th>
              <td>{p.kolor ?? '—'}</td>
              <td>{p.rozmiar ?? '—'}</td>
              <td className="sklep-tabela__liczba">
                {p.quantity}
              </td>
              <td className="sklep-tabela__liczba">
                {p.cenaJednostkowa != null ? formatujCene(p.cenaJednostkowa) : '—'}
              </td>
              <td className="sklep-tabela__liczba">
                {p.wartosc != null ? formatujCene(p.wartosc) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * Podsumowanie zamówienia nad formularzem: numer, stan, kwoty, klient, dostawa, przyciski
 * dozwolonych zmian stanu i historia. Dane czytane świeżo z bazy, tylko dla administratora.
 */
export async function PanelZamowienia({ id, payload, user }: Props) {
  if (id == null || !user || !checkRole(['admin'], user)) return null
  const zamowienie = await payload.findByID({
    collection: 'orders',
    id,
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
  })
  if (!zamowienie || !czyStatusZamowienia(zamowienie.status)) return null

  const status = zamowienie.status
  const adres = zamowienie.shippingAddress
  const czyPrzelew = zamowienie.platnosc?.dostawca === 'przelew'
  const klient = [adres?.firstName, adres?.lastName].filter(Boolean).join(' ')
  const ulica = [adres?.addressLine1, adres?.addressLine2].filter(Boolean).join(', ')
  const miejscowosc = [adres?.postalCode, adres?.city].filter(Boolean).join(' ')
  const numer = zamowienie.numer ?? String(zamowienie.id)
  const historia = [...(zamowienie.historia ?? [])].reverse()
  const pozycje = zamowienie.items ?? []
  const dostawca = zamowienie.platnosc?.dostawca
  const sledzenie = adresSledzenia({
    przewoznik: zamowienie.przesylka?.przewoznik,
    numer: zamowienie.przesylka?.numer,
    nazwaDostawy: zamowienie.dostawa?.nazwa,
  })

  return (
    <section className="sklep-zamowienie" aria-label={`Zamówienie ${numer}`}>
      <header className="sklep-zamowienie__naglowek">
        <div>
          {/* Numer jest już w okruszkach i tytule strony; nagłówek zostaje dla czytnika. */}
          <h2 className="sklep-zamowienie__numer visually-hidden">Zamówienie {numer}</h2>
          <p className="sklep-zamowienie__data">Złożone {formatujDate(zamowienie.createdAt)}</p>
        </div>
        <span className={`sklep-stan sklep-stan--${status}`}>{ETYKIETY_STATUSU[status]}</span>
      </header>

      <p className="sklep-zamowienie__podpowiedz">{podpowiedz(status, czyPrzelew)}</p>

      <AkcjeZamowienia
        zamowienieId={zamowienie.id}
        numer={numer}
        kwotaGrosze={zamowienie.amount ?? 0}
        dozwolone={dozwolonePrzejscia(zamowienie)}
        czyPrzelew={czyPrzelew}
      />
      {status !== 'anulowane' && <OdnosnikRachunku zamowienieId={zamowienie.id} />}

      <dl className="sklep-zamowienie__dane">
        <div>
          <dt>Do zapłaty</dt>
          <dd>
            <strong className="sklep-zamowienie__kwota">
              {formatujCene(zamowienie.amount ?? 0)}
            </strong>
            <span>
              produkty {formatujCene(zamowienie.kwotaPozycji ?? 0)}, dostawa{' '}
              {formatujCene(zamowienie.kwotaDostawy ?? 0)}
            </span>
            <OpisKodu zamowienie={zamowienie} />
          </dd>
        </div>
        <div>
          <dt>Płatność</dt>
          <dd>
            <span>{dostawca ? ETYKIETY_DOSTAWCY[dostawca] : 'Nie wybrano'}</span>
            <span>
              {zamowienie.platnosc?.potwierdzonoO
                ? `opłacono ${formatujDate(zamowienie.platnosc.potwierdzonoO)}`
                : 'jeszcze nie opłacono'}
            </span>
          </dd>
        </div>
        <div>
          <dt>Klient</dt>
          <dd>
            <span>{klient || 'Nie podano nazwiska'}</span>
            {zamowienie.customerEmail && (
              <a
                href={`mailto:${zamowienie.customerEmail.replace(/[?&#\s]/g, encodeURIComponent)}`}
              >
                {zamowienie.customerEmail}
              </a>
            )}
            {adres?.phone && <span>tel. {adres.phone}</span>}
          </dd>
        </div>
        <div>
          <dt>Dostawa</dt>
          <dd>
            <span>{zamowienie.dostawa?.nazwa ?? 'Nie wybrano'}</span>
            {zamowienie.dostawa?.kodPunktu && (
              <span>
                punkt odbioru <strong>{zamowienie.dostawa.kodPunktu}</strong>
              </span>
            )}
            {ulica && <span>{ulica}</span>}
            {miejscowosc && <span>{miejscowosc}</span>}
          </dd>
        </div>
        <ObiecanaWysylka zamowienie={zamowienie} />
        {(zamowienie.przesylka?.numer || zamowienie.przesylka?.wyslanoO) && (
          <div>
            <dt>Przesyłka</dt>
            <dd>
              <span>
                {[zamowienie.przesylka.przewoznik, zamowienie.przesylka.numer]
                  .filter(Boolean)
                  .join(' ') || 'Bez numeru przesyłki'}
              </span>
              {zamowienie.przesylka.wyslanoO && (
                <span>wysłano {formatujDate(zamowienie.przesylka.wyslanoO)}</span>
              )}
              {sledzenie && (
                <a href={sledzenie} target="_blank" rel="noopener noreferrer">
                  Śledź przesyłkę
                </a>
              )}
            </dd>
          </div>
        )}
        {zamowienie.uwagi?.trim() && (
          <div className="sklep-zamowienie__uwagi">
            <dt>Uwagi klienta</dt>
            <dd>
              <span>{zamowienie.uwagi}</span>
            </dd>
          </div>
        )}
      </dl>

      {pozycje.length > 0 && <Pozycje pozycje={pozycje} />}

      <div className="sklep-zamowienie__historia">
        <h3>Historia zmian stanu</h3>
        {historia.length === 0 ? (
          <p>Stan tego zamówienia jeszcze się nie zmieniał.</p>
        ) : (
          <ol>
            {historia.map((wpis, i) => (
              <li key={wpis.id ?? i}>
                <time dateTime={wpis.kiedy ?? undefined}>{formatujDate(wpis.kiedy)}</time>
                <span>
                  {etykietaStanu(wpis.z)} → <strong>{etykietaStanu(wpis.na)}</strong>
                </span>
                <span className="sklep-zamowienie__kto">{ktoIZrodlo(wpis.kto, wpis.zrodlo)}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  )
}
