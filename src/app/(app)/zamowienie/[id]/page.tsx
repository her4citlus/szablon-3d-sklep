import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { formatujDate } from '@/components/sklep/konto/formaty'
import { OcenZakup } from '@/components/sklep/opinie/OcenZakup'
import { DanePrzelewu } from '@/components/sklep/zamowienie/DanePrzelewu'
import { OdnosnikSledzenia } from '@/components/sklep/zamowienie/OdnosnikSledzenia'
import { OdswiezanieStatusu } from '@/components/sklep/zamowienie/OdswiezanieStatusu'
import { PowrotDoKoszyka } from '@/components/sklep/zamowienie/PowrotDoKoszyka'
import { ZaplacTeraz } from '@/components/sklep/zamowienie/ZaplacTeraz'
import { ZapomnijOstatnieZamowienie } from '@/components/sklep/zamowienie/ZapomnijOstatnieZamowienie'
import { opisNapisu } from '@/lib/sklep/napis'
import { etykietaDostawy } from '@/lib/kody/widok'
import { odmiana } from '@/lib/sklep/tekst'
import { formatujCene } from '@/lib/sklep/waluta'
import { pobierzZamowienie, type ZamowienieWidok } from '@/lib/zamowienie'
import { ETYKIETY_STATUSU, type StatusZamowienia } from '@/lib/zamowienie/statusy'

// Adres zawiera token dostępu: strona nie trafia do wyszukiwarek ani do nagłówka Referer.
// Nagłówki `Cache-Control: no-store` i `Referrer-Policy: no-referrer` ustawia next.config.ts.
export const metadata: Metadata = {
  title: 'Potwierdzenie zamówienia',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

export const dynamic = 'force-dynamic'

interface Wlasciwosci {
  params: Promise<{ id: string }>
  searchParams: Promise<{ token?: string | string[]; anulowano?: string | string[] }>
}

interface Naglowek {
  tytul: string
  wstep: string
}

function naglowek(zamowienie: ZamowienieWidok, przerwanaPlatnosc: boolean): Naglowek {
  const email = zamowienie.email ? ` na adres ${zamowienie.email}` : ''
  if (zamowienie.status === 'anulowane') {
    return {
      tytul: 'Zamówienie anulowane',
      wstep:
        'To zamówienie nie zostanie zrealizowane. Jeśli wpłata już wyszła, napisz do nas — zwrócimy pieniądze.',
    }
  }
  if (zamowienie.status === 'wyslane') {
    return {
      tytul: 'Zamówienie wysłane',
      wstep: `Paczka jest w drodze. Informację o wysyłce wysłaliśmy${email}.`,
    }
  }
  if (zamowienie.status === 'w-druku') {
    return {
      tytul: 'Zamówienie w druku',
      wstep: 'Płatność dotarła, a zamówienie jest w druku. O wysyłce damy znać osobnym e-mailem.',
    }
  }
  if (zamowienie.status !== 'oczekuje-na-platnosc') {
    return {
      tytul: 'Dziękujemy za zamówienie',
      wstep: `Płatność dotarła. Potwierdzenie wysłaliśmy${email}, a o wysyłce damy znać osobnym e-mailem.`,
    }
  }
  const instrukcja = zamowienie.instrukcjaPrzelewu
  if (instrukcja) {
    // Zdanie o e-mailu tylko wtedy, gdy wiadomość faktycznie zawiera dane do wpłaty.
    const saDane = Boolean(instrukcja.numerRachunku || instrukcja.telefonBlik)
    return {
      tytul: 'Zamówienie przyjęte',
      wstep:
        saDane && email
          ? `Zaczniemy druk, gdy wpłata dotrze na konto. Dane do przelewu wysłaliśmy też${email}.`
          : 'Zaczniemy druk, gdy wpłata dotrze na konto.',
    }
  }
  if (przerwanaPlatnosc) {
    return {
      tytul: 'Płatność przerwana',
      wstep: 'Zamówienie jest zapisane, ale nieopłacone — nie zaczniemy druku.',
    }
  }
  return {
    tytul: 'Czekamy na potwierdzenie płatności',
    wstep:
      'Operator płatności potwierdza wpłatę zwykle w kilka sekund. Strona sprawdza stan sama przez około minutę; jeśli się nie zmieni, odśwież ją później albo zajrzyj do e-maila.',
  }
}

/** Kroki realizacji pokazywane po opłaceniu (etykiety stanów z `statusy.ts`). */
const KROKI: readonly StatusZamowienia[] = ['oplacone', 'w-druku', 'wyslane']

/** Pasek „Opłacone → W druku → Wysłane”: kroki zrobione, bieżący (`aria-current`) i następne. */
function KrokiRealizacji({ status }: { status: StatusZamowienia }) {
  const biezacy = KROKI.indexOf(status)
  return (
    <ol className="etapy">
      {KROKI.map((krok, numer) => (
        <li
          key={krok}
          className={`etapy__krok${numer <= biezacy ? ' etapy__krok--zrobiony' : ''}`}
          aria-current={numer === biezacy ? 'step' : undefined}
        >
          {ETYKIETY_STATUSU[krok]}
        </li>
      ))}
    </ol>
  )
}

function linieAdresu(adres: ZamowienieWidok['adres']): string[] {
  return [
    [adres.imie, adres.nazwisko].filter(Boolean).join(' '),
    adres.firma ?? '',
    adres.ulica ?? '',
    [adres.kodPocztowy, adres.miasto].filter(Boolean).join(' '),
    adres.telefon ? `tel. ${adres.telefon}` : '',
  ].filter(Boolean)
}

export default async function Potwierdzenie({ params, searchParams }: Wlasciwosci) {
  const [{ id }, { token, anulowano }] = await Promise.all([params, searchParams])
  const zamowienie = await pobierzZamowienie(id, token)
  if (!zamowienie) notFound()

  const czeka = zamowienie.status === 'oczekuje-na-platnosc'
  const platnoscOnline = czeka && !zamowienie.instrukcjaPrzelewu
  const przerwanaPlatnosc = platnoscOnline && anulowano === '1'
  const { tytul, wstep } = naglowek(zamowienie, przerwanaPlatnosc)
  const adres = linieAdresu(zamowienie.adres)
  const dostawa = [
    zamowienie.dostawa.nazwa,
    zamowienie.dostawa.kodPunktu ? `punkt ${zamowienie.dostawa.kodPunktu}` : '',
  ]
    .filter(Boolean)
    .join(', ')

  const tokenTekst = typeof token === 'string' ? token : null

  return (
    <div className="ramka strona potwierdzenie">
      <div className="potwierdzenie__glowne">
        {/* Skrót do zamówienia (adres z tokenem) prowadzi z pustego koszyka do zamówienia, które czeka
          na wpłatę; po opłaceniu albo anulowaniu nie jest już potrzebny. */}
        {!czeka && <ZapomnijOstatnieZamowienie />}

        <header className="strona__glowka">
          <h1 className="strona__tytul">{tytul}</h1>
          <p className="strona__wstep">{wstep}</p>
        </header>

        {KROKI.includes(zamowienie.status) && <KrokiRealizacji status={zamowienie.status} />}

        {/* Stały region: po odświeżeniu danych (OdswiezanieStatusu) czytnik ogłasza nowy stan. */}
        <p className="vh" role="status">
          {`${tytul}. Stan zamówienia: ${zamowienie.statusOpis}.`}
        </p>
        {platnoscOnline && !przerwanaPlatnosc && <OdswiezanieStatusu />}

        {platnoscOnline && (
          <div className="komunikat potwierdzenie__uwaga">
            <p>
              {przerwanaPlatnosc
                ? 'Żeby dokończyć zakup, wróć do płatności. Otworzymy tę samą stronę operatora co wcześniej.'
                : 'Jeśli płatność nie doszła do skutku albo zamknięto stronę operatora, możesz do niej wrócić.'}
            </p>
            <div className="potwierdzenie__akcje">
              <ZaplacTeraz id={zamowienie.id} token={tokenTekst} />
            </div>
            {przerwanaPlatnosc && (
              <p>
                Jeśli pieniądze zeszły z konta, napisz do nas i podaj numer zamówienia — sprawdzimy
                wpłatę.
              </p>
            )}
          </div>
        )}

        {zamowienie.status === 'anulowane' && <PowrotDoKoszyka koszykId={zamowienie.koszykId} />}

        <dl className="dane">
          <div>
            <dt>Numer zamówienia</dt>
            <dd className="konto__kwota" data-testid="numer-zamowienia">
              {zamowienie.numer}
            </dd>
          </div>
          <div>
            <dt>Stan</dt>
            <dd>
              <span className={`stan stan--${zamowienie.status}`} data-testid="status-zamowienia">
                {zamowienie.statusOpis}
              </span>
            </dd>
          </div>
          <div>
            <dt>Złożone</dt>
            <dd>
              <time dateTime={zamowienie.utworzono}>{formatujDate(zamowienie.utworzono)}</time>
            </dd>
          </div>
          {zamowienie.platnosc.nazwaDostawcy && (
            <div>
              <dt>Płatność</dt>
              <dd>{zamowienie.platnosc.nazwaDostawcy}</dd>
            </div>
          )}
          {dostawa && (
            <div>
              <dt>Dostawa</dt>
              <dd>{dostawa}</dd>
            </div>
          )}
          {zamowienie.przesylka && (
            <div>
              <dt>Przesyłka</dt>
              <dd className="konto__rachunek">
                {[zamowienie.przesylka.przewoznik, zamowienie.przesylka.numer]
                  .filter(Boolean)
                  .join(', ')}
              </dd>
              {zamowienie.przesylka.adresSledzenia && (
                <dd>
                  <OdnosnikSledzenia adres={zamowienie.przesylka.adresSledzenia} />
                </dd>
              )}
            </div>
          )}
        </dl>

        {zamowienie.instrukcjaPrzelewu && (
          <DanePrzelewu instrukcja={zamowienie.instrukcjaPrzelewu} />
        )}

        <OcenZakup id={id} token={token} />

        {adres.length > 0 && (
          <section aria-labelledby="potwierdzenie-adres">
            <h2 className="konto__podtytul" id="potwierdzenie-adres">
              Adres dostawy
            </h2>
            <address className="konto__adres">
              {adres.map((linia, numer) => (
                <span key={numer}>{linia}</span>
              ))}
            </address>
          </section>
        )}

        {zamowienie.uwagi && (
          <section aria-labelledby="potwierdzenie-uwagi">
            <h2 className="konto__podtytul" id="potwierdzenie-uwagi">
              Uwagi do zamówienia
            </h2>
            <p className="konto__uwagi">{zamowienie.uwagi}</p>
          </section>
        )}
      </div>

      <section className="potwierdzenie__bok" aria-labelledby="potwierdzenie-rzeczy">
        <h2 className="konto__podtytul" id="potwierdzenie-rzeczy">
          Rzeczy
        </h2>
        <ul className="rzeczy rzeczy--same-nazwy">
          {zamowienie.pozycje.map((pozycja, numer) => {
            const wybor = [pozycja.kolor, pozycja.rozmiar, opisNapisu(pozycja.napis)]
              .filter(Boolean)
              .join(' · ')
            return (
              // Pozycje zamówienia się nie zmieniają, więc numer pozycji jest stabilnym kluczem.
              <li className="rzeczy__wiersz" key={numer}>
                <div>
                  <p className="rzeczy__nazwa">{pozycja.nazwa}</p>
                  <p className="rzeczy__wybor">
                    {wybor ? `${wybor} · ` : ''}
                    {pozycja.ilosc} {odmiana(pozycja.ilosc, 'sztuka', 'sztuki', 'sztuk')} ×{' '}
                    {formatujCene(pozycja.cenaJednostkowaGrosze)}
                  </p>
                </div>
                <span className="cena">{formatujCene(pozycja.wartoscGrosze)}</span>
              </li>
            )
          })}
        </ul>
        <dl className="konto__suma">
          <div>
            <dt>Produkty</dt>
            <dd>{formatujCene(zamowienie.kwotaPozycjiGrosze)}</dd>
          </div>
          <div>
            <dt>{etykietaDostawy(zamowienie.kodRabatowy)}</dt>
            <dd>{formatujCene(zamowienie.kwotaDostawyGrosze)}</dd>
          </div>
          <div className="konto__suma-razem">
            <dt>Razem</dt>
            <dd>{formatujCene(zamowienie.kwotaRazemGrosze)}</dd>
          </div>
        </dl>
      </section>

      <p className="potwierdzenie__akcje potwierdzenie__dalej">
        <Link className="przycisk przycisk--tusz" href="/sklep">
          Wróć do sklepu
        </Link>
        <Link className="odnosnik odnosnik--dotyk" href="/kontakt">
          Pytanie o zamówienie
        </Link>
      </p>
    </div>
  )
}
