import type { Metadata } from 'next'
import Link from 'next/link'
import { Children, Fragment, type ReactNode } from 'react'

import { Poczta } from '@/components/sklep/uklad/Poczta'
import { pobierzDostawy, pobierzUstawienia } from '@/lib/sklep'
import { dataDokumentu, operatorzyPlatnosci, wyliczenie } from '@/lib/sklep/dokumenty'
import { adresSprzedawcy, daneSprzedawcy } from '@/lib/sklep/sprzedawca'
import { bezSierotek } from '@/lib/sklep/tekst'
import { pobierzFaktyDokumentow, type FaktyDokumentow } from '@/lib/sklep/tresciDokumentowSerwer'
import { pobierzDaneDrukuZPliku } from '@/lib/drukZPliku/dane'
import type { Dostawy, Ustawienia } from '@/lib/sklep/typy'
import { pobierzDostawcowPlatnosci } from '@/lib/zamowienie'
import type { DostawcaPlatnosciWidok } from '@/lib/zamowienie/typy'

export const metadata: Metadata = {
  title: 'Polityka prywatności',
  description: 'Jakie dane zbiera sklep, po co, komu je przekazuje i jak długo je przechowuje.',
  alternates: { canonical: '/polityka-prywatnosci' },
}

/** Akapit i punkt listy bez sierotek w kawałkach czystego tekstu. */
const bezSierotekWDzieciach = (dzieci: ReactNode) =>
  Children.map(dzieci, (d) => (typeof d === 'string' ? bezSierotek(d) : d))
const P = ({ children }: { children: ReactNode }) => <p>{bezSierotekWDzieciach(children)}</p>
const Li = ({ children }: { children: ReactNode }) => <li>{bezSierotekWDzieciach(children)}</li>

interface Punkt {
  id: string
  tytul: string
  tresc: ReactNode
}

interface DanePolityki {
  ustawienia: Ustawienia
  dostawy: Dostawy
  platnosci: DostawcaPlatnosciWidok[]
  fakty: FaktyDokumentow
  /** Czy formularz „Druk z Twojego pliku” przyjmuje zapytania. */
  formularzDruku: boolean
}

/** Gdzie napisać w sprawie danych: e-mail z ustawień, a bez niego odesłanie do strony Kontakt. */
function NaPoczte({ email }: { email: string | null }) {
  if (email) {
    return (
      <>
        na <Poczta email={email} />
      </>
    )
  }
  return (
    <>
      jednym ze sposobów ze strony <Link href="/kontakt">Kontakt</Link>
    </>
  )
}

function punktyPolityki(dane: DanePolityki): Punkt[] {
  const { ustawienia, dostawy, platnosci, fakty } = dane
  const formularzDruku = ustawienia.tresci.drukZPliku && dane.formularzDruku
  const { nazwa, email, sprzedawca, zwroty } = ustawienia
  const poczta = <NaPoczte email={email} />
  const adresPocztowy = sprzedawca ? adresSprzedawcy(sprzedawca) : null
  const operatorzy = operatorzyPlatnosci(platnosci.map((p) => p.id))
  const przelew = platnosci.some((p) => p.id === 'przelew')
  // Odbiór osobisty (z miejscem odbioru) nie przekazuje danych przewoźnikowi.
  const przewoznicy = dostawy.metody.filter((d) => !d.miejsce).map((d) => d.nazwa)
  const obowiazujeOd = dataDokumentu(zwroty.obowiazujeOd)

  return [
    {
      id: 'administrator',
      tytul: 'Administrator danych',
      tresc: (
        <>
          <P>
            Administratorem danych osobowych klientów sklepu {nazwa} jest{' '}
            {sprzedawca ? daneSprzedawcy(sprzedawca) : 'Sprzedawca, czyli właściciel sklepu'}.
          </P>
          <P>
            W sprawach danych osobowych można pisać {poczta}
            {adresPocztowy && <> albo na adres: {adresPocztowy}</>}.
          </P>
        </>
      ),
    },
    {
      id: 'jakie-dane',
      tytul: 'Jakie dane zbieramy',
      tresc: (
        <ul>
          <Li>
            Przy zamówieniu: imię i nazwisko, adres dostawy albo wybrany punkt odbioru, adres e-mail,
            numer telefonu (potrzebny przewoźnikowi do doręczenia) i dane do faktury, jeśli Klient
            o nią prosi.
          </Li>
          <Li>Przy zakładaniu konta: adres e-mail, hasło oraz historia zamówień.</Li>
          {formularzDruku && (
            <Li>
              Przy zapytaniu o druk z pliku: imię, adres e-mail, plik modelu, wybrany kolor, liczba
              sztuk i uwagi.
            </Li>
          )}
          <Li>
            Przy opinii o produkcie: ocena, treść opinii i podpis (imię z inicjałem nazwiska) oraz
            numer zamówienia, z którego pochodzi produkt.
          </Li>
          {ustawienia.tresci.drukZPliku ? (
            <Li>
              W wiadomościach e-mail: treść wiadomości i dołączone pliki, np. modele STL lub 3MF do
              druku z pliku Klienta.
            </Li>
          ) : (
            <Li>W wiadomościach e-mail: treść wiadomości i dołączone pliki.</Li>
          )}
          {operatorzy.length > 0 && (
            <Li>
              Dane karty i konta bankowego przy płatności online przetwarza {wyliczenie(operatorzy)}.
              Sklep widzi tylko, czy zamówienie zostało opłacone, i jaką kwotą.
            </Li>
          )}
          {przelew && (
            <Li>
              Przy przelewie Sprzedawca widzi dane z potwierdzenia wpłaty: nadawcę, kwotę i tytuł.
            </Li>
          )}
        </ul>
      ),
    },
    {
      id: 'cele',
      tytul: 'Po co i na jakiej podstawie',
      tresc: (
        <ul>
          <Li>
            wykonanie i wysłanie zamówienia, kontakt w jego sprawie i prowadzenie konta Klienta — bo
            to potrzebne do zawarcia i wykonania umowy (art. 6 ust. 1 lit. b RODO),
          </Li>
          <Li>
            rozpatrzenie zwrotów i reklamacji, prowadzenie księgowości i wystawianie dokumentów
            sprzedaży — bo wymagają tego przepisy (art. 6 ust. 1 lit. c RODO),
          </Li>
          <Li>
            odpowiedź na wiadomości
            {ustawienia.tresci.drukZPliku && ', w tym wycena druku z pliku Klienta,'} sprawdzenie
            i publikacja opinii o produktach oraz obrona przed roszczeniami — na podstawie prawnie
            uzasadnionego interesu Sprzedawcy (art. 6 ust. 1 lit. f RODO).
          </Li>
        </ul>
      ),
    },
    {
      id: 'odbiorcy',
      tytul: 'Komu przekazujemy dane',
      tresc: (
        <>
          <P>Dane przekazujemy tylko tym, którzy są potrzebni do wykonania zamówienia:</P>
          <ul>
            {przewoznicy.length > 0 && (
              <Li>firmie przewozowej wybranej przy zamówieniu ({wyliczenie(przewoznicy)}),</Li>
            )}
            {operatorzy.length > 0 && <Li>operatorowi płatności ({wyliczenie(operatorzy)}),</Li>}
            <Li>firmie utrzymującej sklep i pocztę e-mail,</Li>
            {fakty.powiadomieniaDiscord && (
              <Li>
                serwisowi Discord (Discord Inc., USA) — Sprzedawca dostaje tam powiadomienia
                o zamówieniach na swoim kanale. Trafiają do nich numer zamówienia, kwota, zamówione
                produkty, imię Klienta i miejscowość, bez nazwiska, adresu i danych kontaktowych,
              </Li>
            )}
            <Li>biuru rachunkowemu, jeśli Sprzedawca prowadzi z nim księgowość.</Li>
          </ul>
          {fakty.powiadomieniaDiscord && (
            <P>
              Discord przetwarza dane także poza Europejskim Obszarem Gospodarczym, w Stanach
              Zjednoczonych.
            </P>
          )}
        </>
      ),
    },
    {
      id: 'jak-dlugo',
      tytul: 'Jak długo przechowujemy dane',
      tresc: (
        <ul>
          <Li>
            dane zamówień: tak długo, jak wymagają tego przepisy podatkowe i rachunkowe, oraz do
            przedawnienia roszczeń z umowy,
          </Li>
          <Li>konto Klienta: do jego usunięcia; zamówienia złożone z konta — jak wyżej,</Li>
          <Li>
            wiadomości i pliki do druku przesłane e-mailem: przez czas potrzebny do wykonania
            zlecenia i rozpatrzenia ewentualnej reklamacji,
          </Li>
          {formularzDruku && (
            <Li>
              pliki modeli i dane z formularza zapytania o druk: przechowujemy je na serwerze sklepu
              wyłącznie w celu przygotowania wyceny — po zamknięciu lub odrzuceniu zapytania przez
              30 dni, a gdy zapytanie pozostaje bez dalszej odpowiedzi, przez 90 dni; potem usuwamy
              je automatycznie. Plik widzi tylko obsługa sklepu,
            </Li>
          )}
          <Li>opinie o produktach: do czasu ich usunięcia przez Sprzedawcę albo na prośbę autora.</Li>
        </ul>
      ),
    },
    {
      id: 'prawa',
      tytul: 'Twoje prawa',
      tresc: (
        <>
          <P>
            Możesz poprosić o dostęp do swoich danych, ich poprawienie, usunięcie, ograniczenie
            przetwarzania lub przeniesienie, a także sprzeciwić się ich przetwarzaniu. Możesz też złożyć
            skargę do Prezesa Urzędu Ochrony Danych Osobowych.
          </P>
          <P>
            Wniosek wyślij {poczta}. Odpowiadamy w ciągu miesiąca od jego otrzymania.
          </P>
        </>
      ),
    },
    {
      id: 'cookies',
      tytul: 'Pliki cookies i pamięć przeglądarki',
      tresc: (
        <P>
          Sklep zapisuje w przeglądarce tylko informacje potrzebne do działania: zawartość koszyka,
          zalogowanie do konta i wybrany motyw strony (jasny albo nocny). Sklep nie używa narzędzi
          analitycznych ani reklamowych.
        </P>
      ),
    },
    {
      id: 'zmiany',
      tytul: 'Zmiany polityki',
      tresc: (
        <P>
          {obowiazujeOd ? `Polityka obowiązuje od ${obowiazujeOd}. ` : ''}Zasady zakupów opisuje{' '}
          <Link href="/regulamin">Regulamin</Link>.
        </P>
      ),
    },
  ]
}

export default async function PolitykaPrywatnosci() {
  const [ustawienia, dostawy, platnosci, fakty, druk] = await Promise.all([
    pobierzUstawienia(),
    pobierzDostawy(),
    pobierzDostawcowPlatnosci(),
    pobierzFaktyDokumentow(),
    pobierzDaneDrukuZPliku(),
  ])
  const punkty = punktyPolityki({
    ustawienia,
    dostawy,
    platnosci,
    fakty,
    formularzDruku: druk.przyjmuje,
  })

  return (
    <div className="ramka strona">
      <div className="dwudzial">
        <div className="strona__bok">
          <header className="strona__glowka">
            <h1 className="strona__tytul">Polityka prywatności</h1>
            <p className="strona__wstep">
              {bezSierotek(
                'Jakie dane zbieramy przy zamówieniu, po co, komu je przekazujemy i jak długo je przechowujemy.',
              )}
            </p>
          </header>
          <nav className="spis" aria-label="Punkty polityki prywatności">
            <p className="spis__tytul">Punkty</p>
            <ol className="spis__lista">
              {punkty.map((punkt, numer) => (
                <li key={punkt.id}>
                  <a href={`#${punkt.id}`}>
                    <span className="spis__nr">{numer + 1}.</span>
                    {punkt.tytul}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        </div>

        <div className="tresc">
          {punkty.map((punkt, numer) => (
            // Bez opakowania: style .tresc działają na bezpośrednich dzieciach (odstępy, nagłówki).
            <Fragment key={punkt.id}>
              <h2 id={punkt.id}>
                {numer + 1}. {punkt.tytul}
              </h2>
              {punkt.tresc}
            </Fragment>
          ))}
        </div>
      </div>
    </div>
  )
}
