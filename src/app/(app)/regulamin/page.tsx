import type { Metadata } from 'next'
import Link from 'next/link'
import { Children, Fragment, type ReactNode } from 'react'

import { Poczta } from '@/components/sklep/uklad/Poczta'
import { pobierzDostawy, pobierzUstawienia } from '@/lib/sklep'
import { adresSprzedawcy, adresTelefonu, daneSprzedawcy } from '@/lib/sklep/sprzedawca'
import {
  czasIMiejsceDostawy,
  dataDokumentu,
  dniSlownie,
  operatorzyPlatnosci,
  wyliczenie,
} from '@/lib/sklep/dokumenty'
import { bezSierotek } from '@/lib/sklep/tekst'
import { zdanieOObszarzeWysylki } from '@/lib/sklep/tresci'
import { ZDANIE_O_WERYFIKACJI_OPINII } from '@/lib/sklep/tresciDokumentow'
import { pobierzDaneDrukuZPliku } from '@/lib/drukZPliku/dane'
import { MAKS_PLIK_BAJTY } from '@/lib/drukZPliku/stale'
import type { Dostawy, Ustawienia } from '@/lib/sklep/typy'
import { formatujCene } from '@/lib/sklep/waluta'
import { pobierzDostawcowPlatnosci } from '@/lib/zamowienie'
import type { DostawcaPlatnosciWidok } from '@/lib/zamowienie/typy'
import { dniNaWplate } from '@/lib/zamowienie/terminWplaty'
import { getServerSideURL } from '@/utilities/getURL'

export const metadata: Metadata = {
  title: 'Regulamin',
  description:
    'Zasady składania zamówień, płatności, druku na zamówienie, dostawy, zwrotów i reklamacji.',
  alternates: { canonical: '/regulamin' },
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

interface DaneRegulaminu {
  ustawienia: Ustawienia
  dostawy: Dostawy
  platnosci: DostawcaPlatnosciWidok[]
  adresStrony: string
  dniNaWplate: number
  /** Czy formularz „Druk z Twojego pliku” przyjmuje zapytania (Ustawienia → Druk z pliku). */
  formularzDruku: boolean
}

/** Gdzie napisać do Sprzedawcy: e-mail z ustawień, a bez niego strona Kontakt. */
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

const MEGABAJTY_PLIKU = Math.round(MAKS_PLIK_BAJTY / (1024 * 1024))

/** Sposoby kontaktu ze Sprzedawcą — tylko te, które podał w ustawieniach. */
function SposobyKontaktu({ email, telefon, sprzedawca }: Ustawienia) {
  const adresPocztowy = sprzedawca ? adresSprzedawcy(sprzedawca) : null
  const adresDoDzwonienia = telefon ? adresTelefonu(telefon) : null
  const sposoby: ReactNode[] = [
    email && (
      <Fragment key="email">
        e-mailem: <Poczta email={email} />
      </Fragment>
    ),
    adresPocztowy && <Fragment key="poczta">pocztą tradycyjną: {adresPocztowy}</Fragment>,
    telefon && (
      <Fragment key="telefon">
        telefonicznie: {adresDoDzwonienia ? <a href={adresDoDzwonienia}>{telefon}</a> : telefon}
      </Fragment>
    ),
  ].filter(Boolean)
  if (sposoby.length === 0) {
    return (
      <P>
        Sposoby kontaktu ze Sprzedawcą są na stronie <Link href="/kontakt">Kontakt</Link>.
      </P>
    )
  }
  return (
    <P>
      Ze Sprzedawcą można się skontaktować{' '}
      {sposoby.map((sposob, i) => (
        <Fragment key={i}>
          {i > 0 && (i === sposoby.length - 1 ? ' oraz ' : ', ')}
          {sposob}
        </Fragment>
      ))}
      .
    </P>
  )
}

function punktyRegulaminu(dane: DaneRegulaminu): Punkt[] {
  const { ustawienia, dostawy, platnosci, adresStrony, dniNaWplate, formularzDruku } = dane
  const { nazwa, sprzedawca, czasRealizacji, zwroty, tresci } = ustawienia
  const poczta = <NaPoczte email={ustawienia.email} />
  const { odDni, doDni } = czasRealizacji
  const przelew = platnosci.some((p) => p.id === 'przelew')
  const online = platnosci.filter((p) => p.id !== 'przelew')
  const operatorzy = operatorzyPlatnosci(online.map((p) => p.id))
  const obowiazujeOd = dataDokumentu(zwroty.obowiazujeOd)

  return [
    {
      id: 'sprzedawca',
      tytul: 'Sprzedawca i kontakt',
      tresc: (
        <>
          <P>
            Sklep internetowy {nazwa}, dostępny pod adresem {adresStrony}, prowadzi{' '}
            {sprzedawca ? daneSprzedawcy(sprzedawca) : 'jego właściciel'}, dalej „Sprzedawca”.
          </P>
          <SposobyKontaktu {...ustawienia} />
          <P>
            Regulamin określa zasady składania zamówień, płatności, wykonania i dostawy rzeczy,
            odstąpienia od umowy i reklamacji, a także zasady usług, które sklep świadczy drogą
            elektroniczną.
          </P>
        </>
      ),
    },
    {
      id: 'pojecia',
      tytul: 'Pojęcia',
      tresc: (
        <ul>
          <Li>Klient — osoba, która składa zamówienie w sklepie.</Li>
          <Li>
            Konsument — Klient kupujący w celu niezwiązanym bezpośrednio z jego działalnością
            gospodarczą lub zawodową. Te same prawa przy odstąpieniu od umowy i reklamacjach ma osoba
            prowadząca jednoosobową działalność, gdy zakup nie ma dla niej charakteru zawodowego.
          </Li>
          <Li>
            Produkt — rzecz z katalogu sklepu, wykonywana w technologii druku 3D po złożeniu zamówienia,
            w kolorze filamentu wybranym przez Klienta.
          </Li>
          {tresci.drukZPliku && (
            <Li>
              Wydruk z pliku Klienta — rzecz drukowana według pliku (np. STL lub 3MF) i wymagań
              przesłanych przez Klienta.
            </Li>
          )}
        </ul>
      ),
    },
    {
      id: 'wymagania',
      tytul: 'Wymagania techniczne',
      tresc: (
        <P>
          Do korzystania ze sklepu potrzebne są urządzenie z dostępem do internetu, aktualna przeglądarka
          z włączoną obsługą JavaScriptu i plików cookies oraz aktywny adres e-mail. Podgląd modelu 3D
          wymaga przeglądarki obsługującej WebGL.
        </P>
      ),
    },
    {
      id: 'uslugi',
      tytul: 'Usługi drogą elektroniczną',
      tresc: (
        <>
          <P>Sprzedawca bezpłatnie świadczy w sklepie te usługi drogą elektroniczną:</P>
          <ul>
            <Li>
              konto Klienta — historia zamówień i zapisane adresy dostawy. Umowa o prowadzenie konta
              zostaje zawarta przy rejestracji, na czas nieoznaczony. Klient może ją rozwiązać
              w każdej chwili: wystarczy poprosić {poczta} o usunięcie konta,
            </Li>
            <Li>formularz zamówienia,</Li>
            {tresci.drukZPliku && formularzDruku && (
              <Li>formularz zapytania o druk z pliku Klienta,</Li>
            )}
            <Li>formularz opinii o kupionym produkcie.</Li>
          </ul>
          <P>
            Umowa o korzystanie z formularza zostaje zawarta, gdy Klient zaczyna go wypełniać,
            i kończy się, gdy go wyśle albo opuści stronę. Klient nie może przesyłać treści
            bezprawnych, w tym w uwagach do zamówienia, opiniach i plikach.
          </P>
          <P>
            Reklamacje dotyczące tych usług można składać {poczta}. Sprzedawca odpowiada na nie
            w ciągu 14 dni od otrzymania.
          </P>
        </>
      ),
    },
    {
      id: 'produkty-i-ceny',
      tytul: 'Produkty i ceny',
      tresc: (
        <>
          <P>
            Ceny podane są w złotych polskich i są cenami brutto, czyli kwotami, które płaci Klient.
            Cena nie obejmuje kosztu dostawy, który sklep pokazuje przed złożeniem zamówienia.
          </P>
          <P>
            Produkty nie są trzymane w magazynie. Każdą rzecz drukujemy po złożeniu zamówienia,
            w kolorze filamentu wybranym przez Klienta.
          </P>
          <P>
            Zdjęcia i obracany model 3D pokazują wygląd rzeczy poglądowo. Wydruk 3D ma widoczne warstwy,
            a kolor filamentu może się nieco różnić od koloru na ekranie. Cechy wynikające z technologii
            opisuje strona <Link href="/zwroty#cechy-druku">Zwroty i reklamacje</Link>.
          </P>
        </>
      ),
    },
    {
      id: 'zamowienie',
      tytul: 'Składanie zamówienia',
      tresc: (
        <ol>
          <Li>Klient wybiera produkt, kolor filamentu i rozmiar, jeśli produkt ma kilka rozmiarów.</Li>
          <Li>W koszyku Klient sprawdza zamówienie i przechodzi do jego złożenia.</Li>
          <Li>Klient podaje dane do wysyłki, wybiera sposób dostawy i płatności.</Li>
          <Li>
            Klient potwierdza zamówienie przyciskiem „Zamawiam i płacę”. Zamówienie można złożyć bez
            zakładania konta albo po zalogowaniu.
          </Li>
          <Li>
            Przed złożeniem zamówienia sklep sprawdza kwotę jeszcze raz. Jeśli ceny zmieniły się po
            wejściu Klienta do formularza, zamówienie nie powstaje, a sklep pokazuje nową kwotę do
            potwierdzenia.
          </Li>
          <Li>
            Umowa zostaje zawarta, gdy sklep potwierdzi przyjęcie zamówienia — na stronie zamówienia
            i w wiadomości e-mail. W tej wiadomości Klient dostaje treść zamówienia, dane Sprzedawcy,
            pouczenie o prawie odstąpienia od umowy i odnośniki do regulaminu.
          </Li>
        </ol>
      ),
    },
    {
      id: 'platnosc',
      tytul: 'Płatność',
      tresc: (
        <>
          {platnosci.length > 0 && (
            <P>
              Dostępne metody płatności: {wyliczenie(platnosci.map((p) => p.nazwa))}.
              {operatorzy.length > 0 && ` Płatności online obsługuje ${wyliczenie(operatorzy)}.`}
            </P>
          )}
          {online.length > 0 && (
            <P>
              Przy płatności online Klient płaci zaraz po złożeniu zamówienia, na stronie operatora
              płatności.
            </P>
          )}
          {przelew && (
            <P>
              Przy przelewie dane do wpłaty Klient dostaje po złożeniu zamówienia. Zamówienie
              nieopłacone w ciągu {dniSlownie(dniNaWplate)} sklep anuluje.
            </P>
          )}
          <P>Dowód zakupu Sprzedawca przekazuje Klientowi razem z zamówieniem albo e-mailem.</P>
        </>
      ),
    },
    {
      id: 'realizacja',
      tytul: 'Wykonanie i dostawa',
      tresc: (
        <>
          <P>
            Druk i przygotowanie zamówienia trwa od {odDni} do {doDni} dni roboczych, licząc od
            zaksięgowania płatności. Przy większych zamówieniach Sprzedawca podaje termin w wiadomości
            do Klienta.
          </P>
          {tresci.drukDziennie !== null && (
            <P>
              Przewidywany dzień wysyłki, liczony z bieżącej kolejki druku, sklep pokazuje przy
              produkcie, w formularzu zamówienia i w potwierdzeniu zamówienia. To szacunek przy
              płatności zaksięgowanej w dniu złożenia zamówienia.
            </P>
          )}
          {dostawy.metody.length > 0 && (
            <>
              <P>Do czasu wykonania dochodzi czas dostawy. Dostępne sposoby dostawy:</P>
              <ul>
                {dostawy.metody.map((metoda) => (
                  <Li key={metoda.id}>
                    {metoda.nazwa} —{' '}
                    {metoda.cenaGrosze > 0 ? formatujCene(metoda.cenaGrosze) : 'bez opłaty'},{' '}
                    {czasIMiejsceDostawy(metoda)}
                  </Li>
                ))}
              </ul>
            </>
          )}
          {dostawy.darmowaOdGroszy !== null && (
            <P>
              Przy zamówieniu od {formatujCene(dostawy.darmowaOdGroszy)} dostawa jest darmowa.
            </P>
          )}
          <P>
            Sprzedawca może udostępniać kody na darmową dostawę. Klient wpisuje kod w formularzu
            zamówienia, w polu „Mam kod”. Kod zmniejsza do zera tylko koszt dostawy — nie zmienia cen
            produktów. Warunki kodu, np. termin ważności, liczbę użyć, najmniejszą wartość
            zamówienia albo sposoby dostawy, Sprzedawca podaje razem z kodem. Do jednego zamówienia
            można użyć jednego kodu. Gdy nieopłacone zamówienie zostanie anulowane, kodu można użyć
            ponownie.
          </P>
          <P>{zdanieOObszarzeWysylki(tresci.wysylkaDo)}</P>
        </>
      ),
    },
    {
      id: 'wlasny-plik',
      tytul: 'Wydruk z pliku Klienta',
      tresc: (
        <>
          {formularzDruku ? (
            <P>
              Sprzedawca przyjmuje zlecenia druku z pliku Klienta. Klient wysyła plik (STL albo 3MF,
              do {MEGABAJTY_PLIKU} MB) i opis zamówienia przez formularz na stronie{' '}
              <Link href="/druk-z-pliku">Druk z pliku</Link>. Sprzedawca odpowiada e-mailem z wyceną:
              ceną za całość, materiałem, kolorem i terminem.
            </P>
          ) : (
            <P>
              Sprzedawca przyjmuje zlecenia druku z pliku Klienta przesłanego e-mailem. Cenę, materiał,
              kolor i termin ustala z Klientem w wiadomości, przed rozpoczęciem druku.
            </P>
          )}
          <P>
            Umowa zostaje zawarta, gdy Klient przyjmie wycenę w odpowiedzi na nią — to zamówienie
            z obowiązkiem zapłaty. Wydruk powstaje według projektu Klienta, dlatego Konsument nie może
            odstąpić od takiej umowy bez podania przyczyny (art. 38 ust. 1 pkt 3 ustawy o prawach
            konsumenta). Sprzedawca mówi o tym w wycenie, zanim Klient ją przyjmie.
          </P>
          <ul>
            <Li>
              Klient przesyła tylko pliki, do których druku ma prawo — np. jest ich autorem albo ma
              licencję, która na to pozwala.
            </Li>
            <Li>
              Sprzedawca może odmówić druku pliku, który narusza prawo lub cudze prawa albo którego nie
              da się wydrukować w dobrej jakości. Wtedy zwraca wszystko, co Klient zapłacił.
            </Li>
            <Li>
              Jeśli plik ma błędy, które mogą zepsuć wydruk (np. za cienkie ścianki), Sprzedawca mówi
              o tym przed rozpoczęciem druku.
            </Li>
            <Li>
              Przesłane pliki służą tylko do wykonania zlecenia. Jak długo je przechowujemy, opisuje{' '}
              <Link href="/polityka-prywatnosci#jak-dlugo">Polityka prywatności</Link>.
            </Li>
          </ul>
        </>
      ),
    },
    {
      id: 'zwroty',
      tytul: 'Odstąpienie od umowy i reklamacje',
      tresc: (
        <P>
          Konsument może odstąpić od umowy w ciągu {dniSlownie(zwroty.dniNaOdstapienie)} od otrzymania
          rzeczy. Zasady odstąpienia od umowy, zwrotu rzeczy i składania reklamacji opisuje strona{' '}
          <Link href="/zwroty">Zwroty i reklamacje</Link>, która jest częścią regulaminu. Wzór
          oświadczenia jest na stronie{' '}
          <Link href="/formularz-odstapienia">Formularz odstąpienia od umowy</Link>.
        </P>
      ),
    },
    {
      id: 'opinie',
      tytul: 'Opinie o produktach',
      tresc: (
        <>
          <P>{ZDANIE_O_WERYFIKACJI_OPINII}</P>
          <P>
            Sprzedawca publikuje opinie bez względu na to, czy są pozytywne, czy negatywne. Nie
            publikuje opinii, która narusza prawo, zawiera cudze dane osobowe albo nie dotyczy
            produktu. Przy opinii widać ocenę, jej treść i podpis podany przez autora (imię
            z inicjałem nazwiska).
          </P>
        </>
      ),
    },
    {
      id: 'dane-osobowe',
      tytul: 'Dane osobowe',
      tresc: (
        <P>
          Zasady przetwarzania danych osobowych opisuje{' '}
          <Link href="/polityka-prywatnosci">Polityka prywatności</Link>.
        </P>
      ),
    },
    {
      id: 'spory',
      tytul: 'Rozwiązywanie sporów',
      tresc: (
        <P>
          Konsument może skorzystać z pozasądowych sposobów rozpatrywania reklamacji i dochodzenia
          roszczeń, np. zwrócić się o pomoc do miejskiego lub powiatowego rzecznika konsumentów albo
          do wojewódzkiego inspektoratu Inspekcji Handlowej. Więcej informacji podaje Urząd Ochrony
          Konkurencji i Konsumentów na stronie uokik.gov.pl.
        </P>
      ),
    },
    {
      id: 'koncowe',
      tytul: 'Postanowienia końcowe',
      tresc: (
        <>
          {obowiazujeOd && <P>Regulamin obowiązuje od {obowiazujeOd}.</P>}
          <P>
            O zmianie regulaminu informujemy na tej stronie przed jej wejściem w życie. Do zamówień
            złożonych wcześniej stosuje się regulamin z dnia złożenia zamówienia.
          </P>
        </>
      ),
    },
    // Bez druku z pliku klienta (Treści sklepu) ten punkt znika, a numeracja się przesuwa.
  ].filter((punkt) => tresci.drukZPliku || punkt.id !== 'wlasny-plik')
}

export default async function Regulamin() {
  const [ustawienia, dostawy, platnosci, druk] = await Promise.all([
    pobierzUstawienia(),
    pobierzDostawy(),
    pobierzDostawcowPlatnosci(),
    pobierzDaneDrukuZPliku(),
  ])
  const punkty = punktyRegulaminu({
    ustawienia,
    dostawy,
    platnosci,
    adresStrony: getServerSideURL(),
    dniNaWplate: dniNaWplate(),
    formularzDruku: druk.przyjmuje,
  })

  return (
    <div className="ramka strona">
      <div className="dwudzial">
        <div className="strona__bok">
          <header className="strona__glowka">
            <h1 className="strona__tytul">Regulamin</h1>
            <p className="strona__wstep">
              {bezSierotek(
                `Zasady zakupów w sklepie ${ustawienia.nazwa}: zamówienie, płatność, druk, dostawa i zwroty.`,
              )}
            </p>
          </header>
          <nav className="spis" aria-label="Punkty regulaminu">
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
