import type { Metadata } from 'next'
import Link from 'next/link'

import { FormularzZamowienia } from '@/components/sklep/zamowienie/FormularzZamowienia'
import { pobierzDostawy, pobierzUstawienia } from '@/lib/sklep'
import { pobierzPlanWysylki } from '@/lib/sklep/terminNaWitrynie'
import { adresyKlienta, zalogowanyKlient } from '@/lib/sklep/konto'
import { dzisWPolsce, komunikatWstrzymania, stanUrlopu } from '@/lib/sklep/urlop'
import { pobierzUrlop } from '@/lib/sklep/urlopWitryny'
import type { PolaZamowienia } from '@/lib/sklep/zamowienie'
import { pobierzDostawcowPlatnosci } from '@/lib/zamowienie'
import { poczatkoweKlienta } from '@/lib/zamowienie/adresKlienta'

export const metadata: Metadata = {
  title: 'Zamówienie',
  robots: { index: false, follow: false },
}

/**
 * E-mail i pierwszy zapisany adres zalogowanego klienta (bez adresu — imię i nazwisko z konta);
 * gość zaczyna od pustego formularza.
 */
async function daneKlienta(): Promise<Partial<PolaZamowienia> | null> {
  const { payload, klient } = await zalogowanyKlient()
  if (!klient) return null
  const [adres] = await adresyKlienta({ payload, klient })
  return poczatkoweKlienta(klient, adres)
}

export default async function Zamowienie() {
  const [dostawy, platnosci, klient, urlop, planWysylki] = await Promise.all([
    pobierzDostawy(),
    pobierzDostawcowPlatnosci(),
    daneKlienta(),
    pobierzUrlop(),
    pobierzUstawienia().then(pobierzPlanWysylki),
  ])

  // Bez żadnej metody dostawy albo płatności nie da się złożyć zamówienia — formularz byłby pułapką.
  const przyjmujeZamowienia = dostawy.metody.length > 0 && platnosci.length > 0
  // Strona jest dynamiczna (sesja klienta), więc dzień liczymy przy każdym wejściu.
  const przerwa = stanUrlopu(urlop, dzisWPolsce())

  return (
    <div className="ramka strona">
      <header className="strona__glowka">
        <h1 className="strona__tytul">Zamówienie</h1>
      </header>
      {przerwa?.bezZamowien ? (
        <SklepNaPrzerwie komunikat={komunikatWstrzymania(przerwa)} />
      ) : przyjmujeZamowienia ? (
        <FormularzZamowienia
          dostawy={dostawy}
          platnosci={platnosci}
          poczatkowe={klient ?? {}}
          zalogowany={klient !== null}
          planWysylki={planWysylki}
        />
      ) : (
        <SklepNieprzyjmuje />
      )}
    </div>
  )
}

/** Przerwa z „nie przyjmuj zamówień” (Ustawienia sklepu → Przerwa); serwer i tak odrzuci zamówienie. */
function SklepNaPrzerwie({ komunikat }: { komunikat: string }) {
  return (
    <div className="pusty zamowienie__pusty" data-testid="zamowienie-przerwa">
      <h2 className="pusty__tytul">Sklep ma teraz przerwę</h2>
      <p className="pusty__tekst">{komunikat}</p>
      <Link className="przycisk przycisk--tusz" href="/sklep">
        Wróć do sklepu
      </Link>
    </div>
  )
}

/** Sprzedawca nie włączył żadnej dostawy albo płatności: mówimy to wprost i prowadzimy do kontaktu. */
function SklepNieprzyjmuje() {
  return (
    <div className="pusty zamowienie__pusty">
      <h2 className="pusty__tytul">Sklep chwilowo nie przyjmuje zamówień</h2>
      <p className="pusty__tekst">
        Trwają zmiany w sposobach dostawy albo płatności. Rzeczy w koszyku poczekają — wróć za jakiś
        czas albo napisz do nas, a przyjmiemy zamówienie inną drogą.
      </p>
      <Link className="przycisk przycisk--tusz" href="/kontakt">
        Napisz do nas
      </Link>
    </div>
  )
}
