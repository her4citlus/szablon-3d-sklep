import Link from 'next/link'

import { formatujCene } from '@/lib/sklep/waluta'
import { zdanieOTerminieWplaty } from '@/lib/zamowienie/terminWplaty'
import type { InstrukcjaPrzelewu } from '@/lib/zamowienie/typy'

import { Kopiuj } from './Kopiuj'

interface DanePrzelewuProps {
  instrukcja: InstrukcjaPrzelewu
}

/** Kwota do wklejenia w banku: „138,99”, bez waluty i odstępów. */
const kwotaDoSchowka = (grosze: number): string => (grosze / 100).toFixed(2).replace('.', ',')

/**
 * Dane do przelewu dla zamówienia czekającego na płatność (dostawca `przelew`): na potwierdzeniu
 * zamówienia i w koncie klienta. Kwota stoi w tekście przed rachunkiem — testy B2 czytają z tego
 * bloku pierwszą kwotę. Termin wpłaty z `PRZELEW_DNI_NA_WPLATE` (komponent serwerowy). Gdy sprzedawca nie uzupełnił rachunku ani telefonu BLIK, mówimy to wprost.
 */
export function DanePrzelewu({ instrukcja }: DanePrzelewuProps) {
  const { odbiorca, numerRachunku, tytul, kwotaGrosze, telefonBlik, dopisek } = instrukcja
  const brakDanych = !numerRachunku && !telefonBlik

  return (
    <section aria-labelledby="zamowienie-przelew" data-testid="instrukcja-przelewu">
      <h2 className="konto__podtytul" id="zamowienie-przelew">
        Dane do przelewu
      </h2>
      <p className="konto__wstep-sekcji">
        Zamówienie czeka na wpłatę. Wpisz numer zamówienia w tytule przelewu — po nim rozpoznamy wpłatę.{' '}
        {zdanieOTerminieWplaty()}
      </p>
      <dl className="dane dane--kopiowane">
        <div>
          <dt>Kwota</dt>
          <dd>
            <span className="konto__kwota">{formatujCene(kwotaGrosze)}</span>
            <Kopiuj tekst={kwotaDoSchowka(kwotaGrosze)} czego="kwotę" />
          </dd>
        </div>
        <div>
          <dt>Tytuł przelewu</dt>
          <dd>
            <span className="konto__rachunek">{tytul}</span>
            <Kopiuj tekst={tytul} czego="tytuł przelewu" />
          </dd>
        </div>
        {odbiorca && (
          <div>
            <dt>Odbiorca</dt>
            <dd>
              <span>{odbiorca}</span>
              <Kopiuj tekst={odbiorca} czego="nazwę odbiorcy" />
            </dd>
          </div>
        )}
        {numerRachunku && (
          <div>
            <dt>Numer rachunku</dt>
            <dd>
              <span className="konto__rachunek">{numerRachunku}</span>
              <Kopiuj tekst={numerRachunku.replace(/\s+/g, '')} czego="numer rachunku" />
            </dd>
          </div>
        )}
        {telefonBlik && (
          <div>
            <dt>BLIK na telefon</dt>
            <dd>
              <span className="konto__rachunek">{telefonBlik}</span>
              <Kopiuj tekst={telefonBlik.replace(/\s+/g, '')} czego="numer telefonu do BLIK" />
            </dd>
          </div>
        )}
      </dl>
      {dopisek && <p className="wiersz__dane konto__dopisek">{dopisek}</p>}
      {brakDanych && (
        <p className="komunikat konto__dopisek">
          Sklep nie podał jeszcze danych do wpłaty.{' '}
          <Link className="odnosnik" href="/kontakt">
            Napisz do nas
          </Link>
          , a prześlemy je e-mailem.
        </p>
      )}
    </section>
  )
}
