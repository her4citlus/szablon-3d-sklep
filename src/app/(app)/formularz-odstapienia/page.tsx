import type { Metadata } from 'next'
import Link from 'next/link'
import { Children, type ReactNode } from 'react'

import { Poczta } from '@/components/sklep/uklad/Poczta'
import { pobierzUstawienia } from '@/lib/sklep'
import { dniSlownie } from '@/lib/sklep/dokumenty'
import { bezSierotek } from '@/lib/sklep/tekst'
import { POLA_FORMULARZA_ODSTAPIENIA, adresatFormularza } from '@/lib/sklep/tresciDokumentow'

export const metadata: Metadata = {
  title: 'Formularz odstąpienia od umowy',
  description: 'Wzór formularza odstąpienia od umowy zawartej w sklepie internetowym.',
  alternates: { canonical: '/formularz-odstapienia' },
}

/** Akapit i punkt listy bez sierotek w kawałkach czystego tekstu. */
const bezSierotekWDzieciach = (dzieci: ReactNode) =>
  Children.map(dzieci, (d) => (typeof d === 'string' ? bezSierotek(d) : d))
const P = ({ children }: { children: ReactNode }) => <p>{bezSierotekWDzieciach(children)}</p>
const Li = ({ children }: { children: ReactNode }) => <li>{bezSierotekWDzieciach(children)}</li>

/**
 * Wzór formularza odstąpienia od umowy (załącznik nr 2 do ustawy o prawach konsumenta) z danymi
 * sprzedawcy z ustawień w polu „Adresat”. Wzór, nie porada prawna.
 */
export default async function FormularzOdstapienia() {
  const ustawienia = await pobierzUstawienia()
  const { email, zwroty } = ustawienia
  const adresat = adresatFormularza(ustawienia)

  return (
    <div className="ramka strona">
      <div className="dwudzial">
        <div className="strona__bok">
          <header className="strona__glowka">
            <h1 className="strona__tytul">Formularz odstąpienia od umowy</h1>
            <p className="strona__wstep">
              {bezSierotek(
                `Wzór do wypełnienia, gdy chcesz odstąpić od umowy w ciągu ${dniSlownie(zwroty.dniNaOdstapienie)} od otrzymania paczki. Nie musisz go używać — wystarczy oświadczenie napisane własnymi słowami.`,
              )}
            </p>
          </header>
        </div>

        <div className="tresc">
          <h2 id="jak-wyslac">Jak wysłać</h2>
          <P>
            Skopiuj tekst poniżej do wiadomości e-mail albo wydrukuj go, uzupełnij i wyślij
            {email ? (
              <>
                {' '}
                na <Poczta email={email} />
              </>
            ) : (
              <>
                {' '}
                jednym ze sposobów ze strony <Link href="/kontakt">Kontakt</Link>
              </>
            )}
            . Termin jest zachowany, jeśli wyślesz oświadczenie przed jego upływem. Otrzymanie
            oświadczenia potwierdzimy e-mailem.
          </P>
          <P>
            Jak odesłać rzecz i kiedy zwrócimy pieniądze, opisuje strona{' '}
            <Link href="/zwroty">Zwroty i reklamacje</Link>.
          </P>

          <h2 id="wzor">Wzór formularza odstąpienia od umowy</h2>
          <P>(formularz ten należy wypełnić i odesłać tylko w przypadku chęci odstąpienia od umowy)</P>
          <ul>
            <Li>
              Adresat:{' '}
              {adresat.map((linia, i) => (
                // Linie adresata mogą się powtórzyć (np. adres zwrotów = adres sprzedawcy).
                <span key={`${i}-${linia}`}>
                  {i > 0 && ', '}
                  {linia}
                </span>
              ))}
            </Li>
            {POLA_FORMULARZA_ODSTAPIENIA.map((pole) => (
              <Li key={pole}>{`${pole}: …………………………`}</Li>
            ))}
          </ul>
          <P>(*) Niepotrzebne skreślić.</P>
        </div>
      </div>
    </div>
  )
}
