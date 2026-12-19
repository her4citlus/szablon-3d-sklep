import Image from 'next/image'

import type { PozycjaKoszyka } from '@/lib/sklep/koszyk'
import { opisNapisu } from '@/lib/sklep/napis'
import { formatujCene } from '@/lib/sklep/waluta'

interface PodsumowanieProps {
  pozycje: PozycjaKoszyka[]
  kwotaPozycjiGrosze: number
  /** `null`, dopóki klient nie wybrał dostawy; `kod` — kod na darmową dostawę (dopisek). */
  dostawa: { nazwa: string; cenaGrosze: number; kod?: string | null } | null
  naZmianeKoszyka: () => void
}

/** Rzeczy z koszyka i kwoty: produkty, dostawa, razem. Kwoty to podgląd — zamówienie wycenia serwer. */
export function Podsumowanie({
  pozycje,
  kwotaPozycjiGrosze,
  dostawa,
  naZmianeKoszyka,
}: PodsumowanieProps) {
  const razem = kwotaPozycjiGrosze + (dostawa?.cenaGrosze ?? 0)
  // Wybór dostawy zmienia sumę w innym miejscu strony niż pole radio — czytnik słyszy ją tutaj.
  const ogloszenie = dostawa
    ? `Dostawa: ${dostawa.nazwa}. Razem z dostawą: ${formatujCene(razem)}.`
    : ''

  return (
    <section aria-labelledby="zamowienie-podsumowanie">
      <div className="zamowienie__glowka-boku">
        <h2 className="zamowienie__naglowek" id="zamowienie-podsumowanie">
          Twoje zamówienie
        </h2>
        <button
          className="odnosnik odnosnik--dotyk"
          type="button"
          aria-haspopup="dialog"
          onClick={naZmianeKoszyka}
        >
          Zmień koszyk
        </button>
      </div>

      <ul className="rzeczy">
        {pozycje.map((pozycja) => {
          const wybor = [pozycja.kolor?.nazwa, pozycja.rozmiar?.nazwa, opisNapisu(pozycja.napis)]
            .filter(Boolean)
            .join(' · ')
          return (
            <li className="rzeczy__wiersz" key={pozycja.id}>
              <div className="rzeczy__kafel">
                {pozycja.zdjecie && (
                  <Image src={pozycja.zdjecie.url} alt="" width={128} height={128} sizes="64px" quality={90} />
                )}
              </div>
              <div>
                <p className="rzeczy__nazwa">{pozycja.nazwa}</p>
                <p className="rzeczy__wybor">
                  {wybor ? `${wybor} · ` : ''}
                  {pozycja.ilosc} szt.
                </p>
              </div>
              <span className="cena">{formatujCene(pozycja.cenaSztukiGrosze * pozycja.ilosc)}</span>
            </li>
          )
        })}
      </ul>

      <dl className="konto__suma">
        <div>
          <dt>Produkty</dt>
          <dd>{formatujCene(kwotaPozycjiGrosze)}</dd>
        </div>
        <div>
          <dt>
            Dostawa{dostawa ? `: ${dostawa.nazwa}` : ''}
            {dostawa?.kod && <span className="kod-rabatowy__dopisek"> · kod {dostawa.kod}</span>}
          </dt>
          <dd>{dostawa ? formatujCene(dostawa.cenaGrosze) : 'wybierz sposób'}</dd>
        </div>
        <div className="konto__suma-razem zamowienie__razem">
          <dt>{dostawa ? 'Razem' : 'Razem bez dostawy'}</dt>
          <dd data-testid="zamowienie-suma">{formatujCene(razem)}</dd>
        </div>
      </dl>
      <p className="vh" role="status">
        {ogloszenie}
      </p>
    </section>
  )
}
