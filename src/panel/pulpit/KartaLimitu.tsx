import Link from 'next/link'
import type { Payload } from 'payload'

import { formatujCene } from '@/lib/sklep/waluta'
import { formatujDate } from '@/panel/etykiety'

import {
  pobierzStanLimitu,
  PROG_OSTRZEZENIA,
  ZRODLO_LIMITU,
  type StanLimitu,
} from './limitBezFirmy'

const USTAWIENIA = '/admin/globals/ustawienia-sklepu'
const RZYMSKIE = ['I', 'II', 'III', 'IV'] as const
const procent = (ulamek: number): string => `${Math.floor(ulamek * 100).toLocaleString('pl-PL')}%`

function Komunikat({ stan }: { stan: StanLimitu }) {
  if (stan.poziom === 'przekroczony') {
    return (
      <div className="sklep-limit__komunikat sklep-limit__komunikat--przekroczony" role="alert">
        <p>
          <strong>Przychód w tym kwartale przekroczył limit</strong>
          {stan.przekroczonoO ? ` (${formatujDate(stan.przekroczonoO)}).` : '.'} Według
          biznes.gov.pl od dnia przekroczenia limitu masz 7 dni na zarejestrowanie działalności
          gospodarczej w CEIDG. Sprawdź swoją sytuację na{' '}
          <a href={ZRODLO_LIMITU} target="_blank" rel="noreferrer">
            biznes.gov.pl
          </a>
          .
        </p>
      </div>
    )
  }
  if (stan.poziom === 'blisko') {
    return (
      <div className="sklep-limit__komunikat" role="status">
        <p>
          <strong>Zbliżasz się do limitu</strong> ({procent(PROG_OSTRZEZENIA)} lub więcej). Gdy
          przychód go przekroczy, trzeba będzie zarejestrować działalność.
        </p>
      </div>
    )
  }
  return null
}

function Karta({ stan }: { stan: StanLimitu }) {
  const naglowek = `Przychód w tym kwartale (${RZYMSKIE[stan.kwartal.numer - 1]} kwartał ${stan.kwartal.rok})`
  if (stan.limitGrosze === null) {
    return (
      <>
        <h2 id="pulpit-limit">{naglowek}</h2>
        <p className="sklep-limit__kwoty">
          <strong>{formatujCene(stan.przychodGrosze)}</strong>
        </p>
        <p className="sklep-pulpit__opis">
          Nie wpisano limitu. Uzupełnij go w <Link href={USTAWIENIA}>Ustawieniach sklepu</Link>{' '}
          (zakładka Bez firmy).
        </p>
      </>
    )
  }
  const ulamek = stan.ulamek ?? 0
  return (
    <>
      <h2 id="pulpit-limit">{naglowek}</h2>
      <p className="sklep-limit__kwoty">
        <strong>{formatujCene(stan.przychodGrosze)}</strong> z {formatujCene(stan.limitGrosze)}
        <span> · {procent(ulamek)} limitu</span>
      </p>
      <div className={`sklep-limit__pasek sklep-limit__pasek--${stan.poziom}`} aria-hidden="true">
        <span style={{ inlineSize: `${Math.min(100, ulamek * 100)}%` }} />
      </div>
      <Komunikat stan={stan} />
    </>
  )
}

/**
 * Karta licznika limitu działalności nierejestrowanej. Widoczna tylko, gdy w Ustawieniach sklepu
 * zaznaczono sprzedaż bez firmy. Pulpit sprawdził już, że użytkownik jest administratorem.
 */
export async function KartaLimitu({ payload }: { payload: Payload }) {
  const stan = await pobierzStanLimitu(payload)
  if (!stan) return null
  return (
    <section className="sklep-pulpit__sekcja sklep-limit" aria-labelledby="pulpit-limit">
      <Karta stan={stan} />
      <p className="sklep-pulpit__opis">
        Liczę opłacone zamówienia z tego sklepu ({stan.zamowien}) według dnia opłacenia, razem z
        dostawą; anulowanych nie liczę. Sprzedaż poza sklepem dolicz sam, zwroty odejmij sam.
        Kwartał liczony w czasie polskim. To pomoc w pilnowaniu limitu, nie porada prawna ani
        podatkowa.
      </p>
    </section>
  )
}
