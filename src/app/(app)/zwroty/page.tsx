import type { Metadata } from 'next'
import Link from 'next/link'
import { Children, Fragment, type ReactNode } from 'react'

import { Poczta } from '@/components/sklep/uklad/Poczta'
import { pobierzUstawienia } from '@/lib/sklep'
import { adresZwrotow, dniSlownie } from '@/lib/sklep/dokumenty'
import { bezSierotek } from '@/lib/sklep/tekst'
import type { Ustawienia } from '@/lib/sklep/typy'

export const metadata: Metadata = {
  title: 'Zwroty i reklamacje',
  description:
    'Jak odstąpić od umowy, odesłać rzecz i złożyć reklamację wydruku 3D zamówionego w sklepie.',
  alternates: { canonical: '/zwroty' },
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

/** Gdzie wysłać wiadomość: e-mail z ustawień, a bez niego odesłanie do strony Kontakt. */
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

/** Kolejność punktów strony — numer w odsyłaczu („punkt 7”) liczony z niej, nie wpisany na sztywno. */
const KOLEJNOSC_PUNKTOW = [
  'odstapienie',
  'kolor-na-zamowienie',
  'wlasny-napis',
  'wlasny-plik',
  'cechy-druku',
  'reklamacje',
  'uszkodzenia',
  'adres',
] as const

function punktyZwrotow({ email, sprzedawca, zwroty, tresci }: Ustawienia): Punkt[] {
  const poczta = <NaPoczte email={email} />
  const adres = adresZwrotow(zwroty, sprzedawca)
  // Bez druku z pliku klienta (Treści sklepu) punkt o wydrukach z pliku znika.
  const czyPokazac = (id: string) => tresci.drukZPliku || id !== 'wlasny-plik'
  const numerPunktu = (id: (typeof KOLEJNOSC_PUNKTOW)[number]) =>
    KOLEJNOSC_PUNKTOW.filter(czyPokazac).indexOf(id) + 1

  return [
    {
      id: 'odstapienie',
      tytul: 'Odstąpienie od umowy',
      tresc: (
        <>
          <P>
            Klient będący konsumentem może odstąpić od umowy bez podawania przyczyny w ciągu{' '}
            {dniSlownie(zwroty.dniNaOdstapienie)} od otrzymania rzeczy. Gdy zamówienie przyszło
            w kilku paczkach, termin liczy się od otrzymania ostatniej. Wystarczy wysłać oświadczenie{' '}
            {poczta} przed upływem tego terminu.
          </P>
          <ol>
            <Li>
              Napisz, że odstępujesz od umowy, i podaj numer zamówienia. Możesz użyć{' '}
              <Link href="/formularz-odstapienia">wzoru formularza odstąpienia</Link>, ale nie musisz.
              Otrzymanie oświadczenia potwierdzimy e-mailem.
            </Li>
            <Li>
              Odeślij rzecz na adres do zwrotów (punkt {numerPunktu('adres')}) w ciągu 14 dni od
              wysłania oświadczenia.
            </Li>
            <Li>
              {zwroty.kosztOdeslania === 'sprzedawca'
                ? 'Koszt odesłania rzeczy pokrywa Sprzedawca.'
                : 'Koszt odesłania rzeczy pokrywa Klient.'}
            </Li>
            <Li>
              Pieniądze, razem z kosztem najtańszej dostawy z oferty sklepu, zwracamy w ciągu 14 dni
              od otrzymania oświadczenia, tą samą metodą, którą Klient zapłacił, chyba że Klient
              wyraźnie zgodzi się na inny sposób, który nie wiąże się dla niego z kosztami. Zwrot
              może poczekać, aż rzecz do nas wróci albo Klient pokaże dowód jej odesłania.
            </Li>
          </ol>
          <P>
            Klient odpowiada za zmniejszenie wartości rzeczy, jeśli korzystał z niej w sposób
            wykraczający poza konieczny do sprawdzenia jej charakteru, cech i działania.
          </P>
        </>
      ),
    },
    {
      id: 'kolor-na-zamowienie',
      tytul: 'Rzeczy drukowane w wybranym kolorze',
      tresc: (
        <P>
          Rzeczy z katalogu drukujemy dopiero po zamówieniu, w kolorze filamentu wybranym przez
          Klienta z palety dostępnej przy produkcie. Wybór koloru z tej palety nie odbiera prawa
          odstąpienia od umowy — obowiązują zasady z punktu {numerPunktu('odstapienie')}.
        </P>
      ),
    },
    {
      id: 'wlasny-napis',
      tytul: 'Produkty z własnym napisem',
      tresc: (
        <P>
          Niektóre produkty można zamówić z własnym napisem. Taką rzecz drukujemy według wskazań
          Klienta, dlatego prawo odstąpienia od umowy może jej nie dotyczyć (art. 38 ust. 1 pkt 3
          ustawy o prawach konsumenta). Mówimy o tym przy polu napisu, zanim Klient doda produkt
          do koszyka. Wady takiej rzeczy można reklamować na zasadach z punktu{' '}
          {numerPunktu('reklamacje')}.
        </P>
      ),
    },
    {
      id: 'wlasny-plik',
      tytul: 'Wydruki z pliku Klienta',
      tresc: (
        <P>
          Wydruk z pliku Klienta to rzecz wykonana według projektu i wymagań przesłanych przez
          Klienta. Zgodnie z ustawą o prawach konsumenta od takiej umowy nie można odstąpić. Wady
          wydruku można reklamować na zasadach z punktu {numerPunktu('reklamacje')}.
        </P>
      ),
    },
    {
      id: 'cechy-druku',
      tytul: 'Cechy druku 3D',
      tresc: (
        <>
          <P>Wydruk 3D ma cechy, które wynikają z samej technologii:</P>
          <ul>
            <Li>widoczne warstwy na powierzchni, zwłaszcza na zaokrągleniach,</Li>
            <Li>drobne ślady w miejscach podpór i rozpoczęcia warstwy,</Li>
            <Li>kolor filamentu nieco inny niż na ekranie, zależnie od monitora i oświetlenia,</Li>
            <Li>drobne różnice wymiarów względem opisu produktu.</Li>
          </ul>
          <P>
            Opisujemy je przed zakupem, a wymiary podajemy przy produkcie. Jeśli wydruk różni się od
            opisu albo masz wątpliwości, czy coś jest usterką, zgłoś reklamację — rozpatrzymy ją
            na zasadach z punktu {numerPunktu('reklamacje')}.
          </P>
        </>
      ),
    },
    {
      id: 'reklamacje',
      tytul: 'Reklamacje',
      tresc: (
        <>
          <P>Jeśli rzecz jest uszkodzona albo niezgodna z zamówieniem, napisz {poczta} i podaj:</P>
          <ul>
            <Li>numer zamówienia,</Li>
            <Li>opis problemu,</Li>
            <Li>zdjęcia, na których widać usterkę,</Li>
            <Li>czego oczekujesz: ponownego druku, naprawy, obniżenia ceny albo zwrotu pieniędzy.</Li>
          </ul>
          <P>
            Sprzedawca odpowiada za zgodność rzeczy z umową, jeśli brak zgodności ujawni się w ciągu
            2 lat od otrzymania rzeczy. Klient może żądać naprawy albo wymiany rzeczy, a gdy nie
            jest to możliwe albo Sprzedawca odmówi — obniżenia ceny albo odstąpienia od umowy.
          </P>
          <P>
            Odpowiadamy na reklamację w ciągu 14 dni od jej otrzymania; brak odpowiedzi w tym
            terminie oznacza, że reklamację uznaliśmy. Jeśli do jej rozpatrzenia potrzebna jest sama
            rzecz, poprosimy o odesłanie jej na adres do zwrotów — koszt odesłania reklamowanej
            rzeczy pokrywa Sprzedawca.
          </P>
        </>
      ),
    },
    {
      id: 'uszkodzenia',
      tytul: 'Uszkodzenia w transporcie',
      tresc: (
        <P>
          Jeśli paczka dotarła uszkodzona, zrób zdjęcia opakowania i zawartości i napisz do nas.
          Protokół szkody spisany z kurierem przyspieszy sprawę, ale nie jest warunkiem reklamacji.
        </P>
      ),
    },
    {
      id: 'adres',
      tytul: 'Adres do zwrotów',
      tresc: (
        <>
          <P>{adres ?? 'Adres, na który można odesłać rzecz, podamy w odpowiedzi na Twoją wiadomość.'}</P>
          <P>
            Pozostałe zasady zakupów opisuje <Link href="/regulamin">Regulamin</Link>.
          </P>
        </>
      ),
    },
  ].filter((punkt) => czyPokazac(punkt.id))
}

export default async function ZwrotyIReklamacje() {
  const ustawienia = await pobierzUstawienia()
  const punkty = punktyZwrotow(ustawienia)

  return (
    <div className="ramka strona">
      <div className="dwudzial">
        <div className="strona__bok">
          <header className="strona__glowka">
            <h1 className="strona__tytul">Zwroty i reklamacje</h1>
            <p className="strona__wstep">
              {bezSierotek(
                'Jak odstąpić od umowy, odesłać rzecz i zgłosić usterkę wydruku. Każdą sprawę zaczyna wiadomość e-mail z numerem zamówienia.',
              )}
            </p>
          </header>
          <nav className="spis" aria-label="Punkty strony o zwrotach">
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
