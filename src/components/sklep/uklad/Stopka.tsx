import Link from 'next/link'

import { Logo } from '@/components/sklep/uklad/Logo'
import { Poczta } from '@/components/sklep/uklad/Poczta'
import { PrzelacznikMotywu } from '@/components/sklep/uklad/PrzelacznikMotywu'
import { adresKatalogu } from '@/lib/sklep/filtry'
import { adresTelefonu, daneSprzedawcy } from '@/lib/sklep/sprzedawca'
import { bezSierotek } from '@/lib/sklep/tekst'
import type { Kategoria, Ustawienia } from '@/lib/sklep/typy'

interface StopkaProps {
  ustawienia: Ustawienia
  kategorie: Kategoria[]
}

const INFORMACJE = [
  { adres: '/regulamin', nazwa: 'Regulamin' },
  { adres: '/polityka-prywatnosci', nazwa: 'Polityka prywatności' },
  { adres: '/zwroty', nazwa: 'Zwroty i reklamacje' },
  { adres: '/kontakt', nazwa: 'Kontakt' },
]

export function Stopka({ ustawienia, kategorie }: StopkaProps) {
  const opis = [ustawienia.podpis, ustawienia.opis].filter(Boolean).join('. ')
  const telefon = ustawienia.telefon ? adresTelefonu(ustawienia.telefon) : null
  const { sprzedawca } = ustawienia
  return (
    <footer className="stopka">
      <div className="ramka">
        <div className="stopka__siatka">
          <div className="stopka__marka">
            <Logo nazwa={ustawienia.nazwa} logo={ustawienia.logo} />
            {opis && <p className="stopka__opis">{bezSierotek(opis)}</p>}
            {ustawienia.email && <Poczta className="stopka__poczta" email={ustawienia.email} />}
            {ustawienia.telefon &&
              (telefon ? (
                <a className="stopka__poczta" href={telefon}>
                  {ustawienia.telefon}
                </a>
              ) : (
                <span className="stopka__poczta">{ustawienia.telefon}</span>
              ))}
          </div>
          <nav aria-label="Sklep">
            <h2 className="stopka__tytul">Sklep</h2>
            <ul className="stopka__lista">
              {kategorie.map((kategoria) => (
                <li key={kategoria.slug}>
                  <Link href={adresKatalogu({ kategoria: kategoria.slug })}>{kategoria.nazwa}</Link>
                </li>
              ))}
              {ustawienia.tresci.drukZPliku && (
                <li>
                  <Link href="/#wlasny-plik">Druk z własnego pliku</Link>
                </li>
              )}
              <li>
                <Link href="/konto">Twoje konto</Link>
              </li>
            </ul>
          </nav>
          <nav aria-label="Informacje">
            <h2 className="stopka__tytul">Informacje</h2>
            <ul className="stopka__lista">
              {INFORMACJE.map((pozycja) => (
                <li key={pozycja.adres}>
                  <Link href={pozycja.adres}>{pozycja.nazwa}</Link>
                </li>
              ))}
              <li>
                <Link href="/#pytania">Pytania i odpowiedzi</Link>
              </li>
            </ul>
          </nav>
        </div>
        <div className="stopka__dol">
          <span>
            © {new Date().getFullYear()} {ustawienia.nazwa}
            {sprzedawca && <span className="stopka__sprzedawca">Sprzedawca: {daneSprzedawcy(sprzedawca)}</span>}
          </span>
          <PrzelacznikMotywu />
        </div>
      </div>
    </footer>
  )
}
