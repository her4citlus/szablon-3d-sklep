'use client'

// Musi zostać pierwszym importem: wyłącza kompilację w Zod, zanim powstanie schemat zamówienia.
import './zodBezKompilacji'

import { useCart, useEcommerce } from '@payloadcms/plugin-ecommerce/client/react'
import Link from 'next/link'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useForm, useWatch } from 'react-hook-form'

import { Pole, ZDANIE_O_WYMAGANYCH } from '@/components/sklep/konto/Pole'
import { useSzuflada } from '@/components/sklep/koszyk/Szuflada'
import { useFokusPoRenderze, useZamontowano } from '@/components/sklep/wysylka'
import { czasIMiejsceDostawy } from '@/lib/sklep/dokumenty'
import {
  pozycjeKoszyka,
  stanKoszyka,
  sumaKoszyka,
  sztukWKoszyku,
  type ZrodlaKoszyka,
} from '@/lib/sklep/koszyk'
import type { PlanWysylki } from '@/lib/sklep/terminWysylki'
import type { Dostawy } from '@/lib/sklep/typy'
import {
  bezpiecznyAdresPlatnosci,
  bezpiecznyAdresPotwierdzenia,
  bladPunktu,
  bledyNaPola,
  daneZFormularza,
  odciskProby,
  zachowajKluczPoBledzie,
  zdanieBledu,
  type NazwaPola,
  type PolaZamowienia,
} from '@/lib/sklep/zamowienie'
import { nowyKluczIdempotencji, zlozZamowienie } from '@/lib/zamowienie/klient'
import { sprawdzDaneZamowienia, type BledyPol } from '@/lib/zamowienie/schemat'
import type { DostawcaPlatnosciWidok } from '@/lib/zamowienie/typy'

import { CenaDostawy } from './CenaDostawy'
import { GrupaWyboru } from './GrupaWyboru'
import { KodRabatowy, useKodRabatowy } from './KodRabatowy'
import {
  cenaOpcjiDostawy,
  dostawaDoPodsumowania,
  kodDoDanych,
  koszykDoSprawdzenia,
  kwotaDoPorownania,
} from './kodWFormularzu'
import { zapamietajOstatnieZamowienie } from './ostatnieZamowienie'
import { Podsumowanie } from './Podsumowanie'
import { PustyKoszyk } from './PustyKoszyk'
import { TerminWysylki } from './TerminWysylki'

/** Klucze, pod którymi wtyczka sklepu trzyma koszyk gościa w pamięci przeglądarki. */
const KLUCZ_KOSZYKA = 'cart'
const KLUCZ_SEKRETU = 'cart_secret'
/**
 * Po tylu sekundach wczytywania pokazujemy błąd zamiast szkieletu. To nie jest stan „brak koszyka”
 * (ten wynika z tego, co wiedzą wtyczka i pamięć przeglądarki), tylko zabezpieczenie na awarię sieci.
 */
const CZAS_DO_BLEDU_WCZYTANIA_MS = 15_000
/** Co tyle sprawdzamy pamięć przeglądarki: wtyczka kasuje z niej koszyk, którego serwer nie zna. */
const ODSTEP_SPRAWDZANIA_PAMIECI_MS = 250
/** Konflikt koszyka (np. już zamówiony) — jedyny błąd, który zostaje widoczny przy pustym koszyku. */
const STATUS_KONFLIKTU = 409

const POPRAW_POLA = 'Popraw zaznaczone pola i wyślij zamówienie jeszcze raz.'
const WCZYTUJE = 'Wczytuję koszyk…'
const SKLADAM = 'Składam zamówienie…'
const BLAD_WCZYTANIA = 'Nie udało się wczytać koszyka. Sprawdź internet i odśwież stronę.'
const ZAMOWIENIE_BEZ_ADRESU =
  'Zamówienie zostało przyjęte, ale nie udało się otworzyć jego strony. Odnośnik do zamówienia jest w e-mailu z potwierdzeniem.'
const ZLY_ADRES_PLATNOSCI =
  'Zamówienie jest zapisane, ale nie udało się bezpiecznie otworzyć strony płatności. Napisz do nas przez stronę Kontakt — pomożemy dokończyć płatność.'
/** Wyszukiwarka punktów InPost; zwykły odnośnik w nowej karcie nie wymaga zmian CSP. */
const WYSZUKIWARKA_PACZKOMATOW = 'https://inpost.pl/znajdz-paczkomat'

/** Paczkomat InPost poznajemy po kluczu albo nazwie metody (inne punkty odbioru mają własne mapy). */
function czyPaczkomatInPost(metoda: Dostawy['metody'][number]): boolean {
  return /paczkomat|inpost/i.test(`${metoda.id} ${metoda.nazwa}`)
}

/** Odczyt z pamięci przeglądarki; przy zablokowanej pamięci (tryb prywatny, polityka) zwraca `null`. */
function zPamieci(klucz: string): string | null {
  try {
    return localStorage.getItem(klucz)
  } catch {
    return null
  }
}

function sluchajPamieci(zmiana: () => void): () => void {
  const zegar = setInterval(zmiana, ODSTEP_SPRAWDZANIA_PAMIECI_MS)
  window.addEventListener('storage', zmiana)
  return () => {
    clearInterval(zegar)
    window.removeEventListener('storage', zmiana)
  }
}

/** Czy wtyczka ma w pamięci przeglądarki koszyk do wczytania (na serwerze: nie wiadomo, `false`). */
function useKoszykWPamieci(): boolean {
  return useSyncExternalStore(
    sluchajPamieci,
    () => zPamieci(KLUCZ_KOSZYKA) !== null,
    () => false,
  )
}

interface FormularzZamowieniaProps {
  dostawy: Dostawy
  platnosci: DostawcaPlatnosciWidok[]
  /** Dane zalogowanego klienta (e-mail, zapisany adres) albo pusty obiekt dla gościa. */
  poczatkowe: Partial<PolaZamowienia>
  zalogowany: boolean
  /** Kolejka druku do „Zamów dziś, wyślemy około …”; null = stały Czas realizacji (bez zdania). */
  planWysylki?: PlanWysylki | null
}

type BledyPolFormularza = Partial<Record<NazwaPola, string>>

interface KomunikatFormularza {
  tekst: string
  /** Błąd ogólny ogłaszamy jako alert; przy błędach pól czytnik słyszy pole z fokusem. */
  ogolny: boolean
  /** Kod HTTP błędu z serwera; `null` dla błędów z walidacji w przeglądarce. */
  status: number | null
  /** Koszyk, którego dotyczy komunikat — po zmianie pozycji komunikat jest nieaktualny. */
  kluczPozycji: string
  /** Kolejny numer: ten sam tekst drugi raz to nowy element, więc alert zabrzmi znowu. */
  numer: number
}

const PUSTE: PolaZamowienia = {
  email: '',
  imie: '',
  nazwisko: '',
  telefon: '',
  ulica: '',
  kodPocztowy: '',
  miasto: '',
  dostawa: '',
  punktOdbioru: '',
  platnosc: '',
  uwagi: '',
  zgodaRegulamin: false,
}

/** Stan „wczytuję” zamiast pól i zamiast pustego koszyka: o koszyku jeszcze nic nie wiadomo. */
function Szkielet() {
  return (
    <div className="pusty zamowienie__pusty" aria-busy="true">
      <p className="zamowienie__cicho" role="status">
        {WCZYTUJE}
      </p>
    </div>
  )
}

function BladWczytania() {
  return (
    <div className="pusty zamowienie__pusty">
      <p className="komunikat komunikat--blad" role="alert">
        {BLAD_WCZYTANIA}
      </p>
      {/* Zwykły odnośnik, nie <Link>: pełne przeładowanie wczytuje koszyk od nowa. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- celowe pełne przeładowanie: wtyczka koszyka wczytuje koszyk od nowa tylko przy starcie strony. */}
      <a className="przycisk przycisk--tusz" href="/zamowienie">
        Odśwież stronę
      </a>
    </div>
  )
}

export function FormularzZamowienia({
  dostawy,
  platnosci,
  poczatkowe,
  zalogowany,
  planWysylki = null,
}: FormularzZamowieniaProps) {
  const { cart, refreshCart } = useCart()
  const { user: klientWtyczki } = useEcommerce()
  const { otworz } = useSzuflada()
  const zamontowano = useZamontowano()
  const koszykWPamieci = useKoszykWPamieci()
  const { register, handleSubmit, setFocus, control } = useForm<PolaZamowienia>({
    defaultValues: {
      ...PUSTE,
      ...poczatkowe,
      // Jedyny sposób płatności nie wymaga decyzji klienta.
      platnosc: platnosci.length === 1 ? platnosci[0].id : '',
    },
  })
  const ustawFokus = useFokusPoRenderze(setFocus)
  const [bledy, setBledy] = useState<BledyPolFormularza>({})
  const [komunikat, setKomunikat] = useState<KomunikatFormularza | null>(null)
  const [ogloszenie, setOgloszenie] = useState('')
  const [wysylanie, setWysylanie] = useState(false)
  const [czasMinal, setCzasMinal] = useState(false)
  const proba = useRef<{ klucz: string; odcisk: string } | null>(null)
  const wToku = useRef(false)
  const numerKomunikatu = useRef(0)

  const stanBazowy = stanKoszyka({
    zamontowano,
    koszyk: cart,
    zalogowany,
    klient: klientWtyczki as ZrodlaKoszyka['klient'],
    koszykWPamieci,
  })
  const stan = stanBazowy === 'wczytywanie' && czasMinal ? 'blad' : stanBazowy
  // Koniec wczytywania zeruje licznik od razu w renderze: kolejne wczytywanie liczy czas od nowa.
  if (stanBazowy !== 'wczytywanie' && czasMinal) setCzasMinal(false)

  useEffect(() => {
    if (stanBazowy !== 'wczytywanie') return
    const zegar = setTimeout(() => setCzasMinal(true), CZAS_DO_BLEDU_WCZYTANIA_MS)
    return () => clearTimeout(zegar)
  }, [stanBazowy])

  useEffect(() => {
    // Powrót „wstecz” ze strony płatności przywraca stronę z pamięci przeglądarki (bfcache) razem
    // ze starym koszykiem: odblokuj przycisk i wczytaj koszyk od nowa (po zamówieniu jest pusty).
    const poPowrocie = (zdarzenie: PageTransitionEvent) => {
      if (!zdarzenie.persisted) return
      wToku.current = false
      setWysylanie(false)
      setOgloszenie('')
      refreshCart().catch(() => window.location.reload())
    }
    window.addEventListener('pageshow', poPowrocie)
    return () => window.removeEventListener('pageshow', poPowrocie)
  }, [refreshCart])

  const pozycje = pozycjeKoszyka(cart)
  const kluczPozycji = pozycje.map((p) => `${p.id}:${p.ilosc}`).join('|')
  const aktualnyKomunikat = komunikat?.kluczPozycji === kluczPozycji ? komunikat : null
  const kwotaPozycji = sumaKoszyka(pozycje)
  // `useWatch`, nie `watch`: funkcja `watch` wyłącza kompilator Reacta dla całego komponentu.
  const dostawa = useWatch({ control, name: 'dostawa' })
  const wybranaDostawa = dostawy.metody.find((m) => m.id === dostawa) ?? null
  const kodRabatowy = useKodRabatowy({
    koszyk: () => koszykDoSprawdzenia(cart?.id, zPamieci(KLUCZ_SEKRETU)),
    dostawa: dostawa ?? '',
    kluczPozycji,
  })
  // Jedna wycena dostawy dla listy opcji i podsumowania (próg darmowej dostawy, potem kod).
  const warunkiDostawy = {
    kwotaPozycjiGrosze: kwotaPozycji,
    darmowaOdGroszy: dostawy.darmowaOdGroszy,
    kod: kodRabatowy.wWycenie,
  }
  const dostawaPodsumowania = dostawaDoPodsumowania(wybranaDostawa, warunkiDostawy)

  if (stan === 'wczytywanie') return <Szkielet />
  if (stan === 'blad') return <BladWczytania />
  if (pozycje.length === 0) {
    // Do pustego koszyka przechodzi tylko odmowa koszyka (np. „już zamówiony”), nie błędy pól.
    const bladKoszyka = komunikat?.status === STATUS_KONFLIKTU ? komunikat.tekst : null
    return <PustyKoszyk komunikat={bladKoszyka} />
  }

  function pokazKomunikat(tekst: string, ogolny: boolean, status: number | null) {
    numerKomunikatu.current += 1
    setKomunikat(
      tekst ? { tekst, ogolny, status, kluczPozycji, numer: numerKomunikatu.current } : null,
    )
  }

  /** Rejestracja pola: zmiana wartości zdejmuje błąd tego pola. */
  const pole = (nazwa: NazwaPola) =>
    register(nazwa, {
      onChange: () => {
        if (!bledy[nazwa]) return
        const pozostale = { ...bledy, [nazwa]: undefined }
        setBledy(pozostale)
        // Ostatni poprawiony błąd zdejmuje też zdanie „Popraw zaznaczone pola”.
        if (!Object.values(pozostale).some(Boolean)) setKomunikat(null)
      },
    })

  /** Błędy pól: fokus na pierwszym polu po renderze (z `aria-invalid`), podsumowanie bez ogłaszania. */
  function pokazBledy(zrodlo: BledyPol, zdanie: string) {
    const { pola, ogolne } = bledyNaPola(zrodlo)
    setBledy(Object.fromEntries(pola.map((b) => [b.pole, b.komunikat])))
    const tekst = [pola.length > 0 ? zdanie : '', ...ogolne].filter(Boolean).join(' ')
    pokazKomunikat(tekst, pola.length === 0, null)
    if (pola.length > 0) ustawFokus(pola[0].pole)
  }

  async function wyslij(pola: PolaZamowienia) {
    // Znacznik w refie, nie w stanie: drugi Enter albo podwójne kliknięcie przychodzi przed renderem.
    if (wToku.current) return
    if (!cart) {
      // Koszyk wczytuje się od nowa (np. po powrocie wstecz) — mówimy to zamiast milczeć.
      setOgloszenie(WCZYTUJE)
      return
    }
    setKomunikat(null)
    setBledy({})
    setOgloszenie('')

    const koszyk = { id: cart.id, sekret: zPamieci(KLUCZ_SEKRETU) }
    // Suma z podsumowania idzie tylko do porównania: inna kwota na serwerze = brak zamówienia.
    const dane = {
      ...daneZFormularza(pola, koszyk, dostawy.metody),
      ...kodDoDanych(kodRabatowy),
      ...kwotaDoPorownania(kwotaPozycji, dostawaPodsumowania),
    }
    const sprawdzone = sprawdzDaneZamowienia(dane)
    const lokalne = {
      ...(sprawdzone.ok ? {} : sprawdzone.bledy),
      ...bladPunktu(pola, dostawy.metody),
    }
    if (!sprawdzone.ok || Object.keys(lokalne).length > 0) {
      pokazBledy(lokalne, POPRAW_POLA)
      return
    }

    // Ten sam klucz tylko dla tej samej próby (te same dane i koszyk) — np. po zerwanym połączeniu.
    const odcisk = odciskProby(dane, pozycje)
    if (proba.current?.odcisk !== odcisk) proba.current = { klucz: nowyKluczIdempotencji(), odcisk }

    wToku.current = true
    setWysylanie(true)
    setOgloszenie(SKLADAM)
    // Do serwera idą dane po walidacji (przycięte, ze zgodą `true`); serwer i tak sprawdza je od nowa.
    const wynik = await zlozZamowienie(sprawdzone.dane, proba.current.klucz)
    // Po udanym zamówieniu przycisk zostaje zablokowany do końca przejścia na następną stronę.
    if (wynik.rodzaj === 'instrukcja' || wynik.rodzaj === 'przekierowanie') {
      // Adresy z odpowiedzi serwera przechodzą przez sito, zanim przeglądarka na nie przejdzie.
      const potwierdzenie = bezpiecznyAdresPotwierdzenia(wynik.zamowienie?.adresPotwierdzenia)
      const platnosc =
        wynik.rodzaj === 'przekierowanie'
          ? bezpiecznyAdresPlatnosci(wynik.adres, window.location.origin)
          : null
      // Przy płatności online strona potwierdzenia bez płatności mówiłaby „czekamy na wpłatę”.
      const cel = wynik.rodzaj === 'przekierowanie' ? platnosc : potwierdzenie
      if (cel) {
        // Skrót także przy przelewie: po „wstecz” pusty koszyk pokaże „Zobacz zamówienie”.
        if (potwierdzenie) zapamietajOstatnieZamowienie(potwierdzenie)
        // Pełne przejście: wtyczka sklepu wczyta koszyk od nowa i odłoży ten już zamówiony.
        window.location.assign(cel)
        return
      }
    }

    wToku.current = false
    setWysylanie(false)
    setOgloszenie('')
    if (wynik.rodzaj === 'przekierowanie') {
      pokazKomunikat(ZLY_ADRES_PLATNOSCI, true, null)
      return
    }
    if (wynik.rodzaj === 'instrukcja') {
      pokazKomunikat(ZAMOWIENIE_BEZ_ADRESU, true, null)
      return
    }
    if (wynik.rodzaj === 'bledy') {
      proba.current = null
      if (wynik.bledy.kodRabatowy) kodRabatowy.odrzuc(wynik.bledy.kodRabatowy)
      // Zmieniona kwota: koszyk z bazy od nowa, żeby podsumowanie pokazało aktualne ceny.
      if (wynik.bledy.kwotaPokazana) refreshCart().catch(() => window.location.reload())
      pokazBledy(wynik.bledy, wynik.komunikat || POPRAW_POLA)
      return
    }
    if (!zachowajKluczPoBledzie(wynik.status)) proba.current = null
    pokazKomunikat(zdanieBledu(wynik.komunikat, wynik.status), true, wynik.status)
  }

  const opcjeDostawy = dostawy.metody.map((metoda) => {
    const punkt = metoda.wymagaPunktu ? 'Po wyborze podasz kod punktu odbioru.' : ''
    return {
      wartosc: metoda.id,
      nazwa: metoda.nazwa,
      dopisek: [czasIMiejsceDostawy(metoda), punkt].filter(Boolean).join(' · '),
      bok: <CenaDostawy cena={cenaOpcjiDostawy(metoda, warunkiDostawy)} />,
    }
  })
  const opcjePlatnosci = platnosci.map((p) => ({ wartosc: p.id, nazwa: p.nazwa, dopisek: p.opis }))

  return (
    <form
      className="zamowienie"
      method="post"
      // Obsługa składana w zdarzeniu: `wyslij` czyta refy (blokada drugiego wysłania, klucz próby),
      // więc nie może trafić do `handleSubmit` w trakcie renderu.
      onSubmit={(zdarzenie) => handleSubmit(wyslij)(zdarzenie)}
      noValidate
      aria-busy={wysylanie || undefined}
    >
      <div className="zamowienie__pola">
        <p className="formularz__podpowiedz">{ZDANIE_O_WYMAGANYCH}</p>
        <section className="zamowienie__sekcja" aria-labelledby="zamowienie-kontakt">
          <h2 className="zamowienie__naglowek" id="zamowienie-kontakt">
            Kontakt
          </h2>
          <div className="formularz__rzad">
            <Pole
              id="zamowienie-email"
              etykieta="E-mail"
              type="email"
              autoComplete="email"
              wymagane
              rejestracja={pole('email')}
              blad={bledy.email}
              podpowiedz="Tu wyślemy potwierdzenie i informację o wysyłce."
            />
            <Pole
              id="zamowienie-telefon"
              etykieta="Telefon"
              type="tel"
              autoComplete="tel"
              wymagane
              rejestracja={pole('telefon')}
              blad={bledy.telefon}
              podpowiedz="Dla kuriera albo powiadomienia z paczkomatu."
            />
          </div>
        </section>

        <section className="zamowienie__sekcja" aria-labelledby="zamowienie-adres">
          <h2 className="zamowienie__naglowek" id="zamowienie-adres">
            Adres
          </h2>
          <div className="formularz">
            <div className="formularz__rzad">
              <Pole
                id="zamowienie-imie"
                etykieta="Imię"
                autoComplete="given-name"
                wymagane
                rejestracja={pole('imie')}
                blad={bledy.imie}
              />
              <Pole
                id="zamowienie-nazwisko"
                etykieta="Nazwisko"
                autoComplete="family-name"
                wymagane
                rejestracja={pole('nazwisko')}
                blad={bledy.nazwisko}
              />
            </div>
            <Pole
              id="zamowienie-ulica"
              etykieta="Ulica, numer domu i mieszkania"
              autoComplete="street-address"
              wymagane
              rejestracja={pole('ulica')}
              blad={bledy.ulica}
            />
            <div className="formularz__rzad formularz__rzad--kod">
              <Pole
                id="zamowienie-kod"
                etykieta="Kod pocztowy"
                autoComplete="postal-code"
                inputMode="numeric"
                wymagane
                rejestracja={pole('kodPocztowy')}
                blad={bledy.kodPocztowy}
                podpowiedz="Format 00-000; samo 5 cyfr też wystarczy."
              />
              <Pole
                id="zamowienie-miasto"
                etykieta="Miejscowość"
                autoComplete="address-level2"
                wymagane
                rejestracja={pole('miasto')}
                blad={bledy.miasto}
              />
            </div>
          </div>
        </section>

        <GrupaWyboru
          id="zamowienie-dostawa"
          tytul="Dostawa"
          opcje={opcjeDostawy}
          rejestracja={pole('dostawa')}
          blad={bledy.dostawa}
        >
          {wybranaDostawa?.wymagaPunktu && (
            <div className="zamowienie__punkt">
              <Pole
                id="zamowienie-punkt"
                etykieta="Kod punktu odbioru"
                autoComplete="off"
                autoCapitalize="characters"
                wymagane
                rejestracja={pole('punktOdbioru')}
                blad={bledy.punktOdbioru}
                podpowiedz={
                  czyPaczkomatInPost(wybranaDostawa) ? (
                    <>
                      Kod z mapy paczkomatów, np. KRA01M.{' '}
                      <a
                        className="odnosnik"
                        href={WYSZUKIWARKA_PACZKOMATOW}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Znajdź paczkomat InPost
                      </a>
                    </>
                  ) : (
                    'Kod z mapy przewoźnika, np. KRA01M.'
                  )
                }
              />
            </div>
          )}
        </GrupaWyboru>

        <GrupaWyboru
          id="zamowienie-platnosc"
          tytul="Płatność"
          opcje={opcjePlatnosci}
          rejestracja={pole('platnosc')}
          blad={bledy.platnosc}
        />

        <section className="zamowienie__sekcja" aria-labelledby="zamowienie-uwagi-tytul">
          <h2 className="zamowienie__naglowek" id="zamowienie-uwagi-tytul">
            Uwagi
          </h2>
          <div className="formularz__pole">
            <label className="formularz__etykieta" htmlFor="zamowienie-uwagi">
              Uwagi do zamówienia
              <span className="formularz__opcjonalne"> (opcjonalnie)</span>
            </label>
            <textarea
              className="pole-tekst"
              id="zamowienie-uwagi"
              rows={3}
              aria-invalid={bledy.uwagi ? true : undefined}
              aria-describedby={bledy.uwagi ? 'zamowienie-uwagi-blad' : undefined}
              {...pole('uwagi')}
            />
            {bledy.uwagi && (
              <p className="formularz__blad" id="zamowienie-uwagi-blad">
                {bledy.uwagi}
              </p>
            )}
          </div>
        </section>
      </div>

      <div className="zamowienie__bok">
        <Podsumowanie
          pozycje={pozycje}
          kwotaPozycjiGrosze={kwotaPozycji}
          dostawa={dostawaPodsumowania}
          naZmianeKoszyka={otworz}
        />
        <KodRabatowy stan={kodRabatowy} />
        <TerminWysylki plan={planWysylki} sztuk={sztukWKoszyku(pozycje)} />

        <div className="zgoda">
          <label className="zgoda__etykieta">
            <input
              className="zgoda__znak"
              type="checkbox"
              aria-required="true"
              aria-invalid={bledy.zgodaRegulamin ? true : undefined}
              aria-describedby={bledy.zgodaRegulamin ? 'zamowienie-zgoda-blad' : undefined}
              {...pole('zgodaRegulamin')}
            />
            <span>Akceptuję regulamin sklepu i znam politykę prywatności.</span>
          </label>
          {/* Odnośniki poza etykietą: kliknięcie w nie nie przełącza zgody. */}
          <p className="formularz__podpowiedz">
            Przeczytaj{' '}
            <Link className="odnosnik" href="/regulamin" target="_blank" rel="noopener noreferrer">
              regulamin sklepu
            </Link>{' '}
            i{' '}
            <Link
              className="odnosnik"
              href="/polityka-prywatnosci"
              target="_blank"
              rel="noopener noreferrer"
            >
              politykę prywatności
            </Link>
            <span className="vh"> (odnośniki otwierają się w nowej karcie)</span>.
          </p>
          {bledy.zgodaRegulamin && (
            <p className="formularz__blad" id="zamowienie-zgoda-blad">
              {bledy.zgodaRegulamin}
            </p>
          )}
        </div>

        <div className="zamowienie__komunikat">
          {aktualnyKomunikat && (
            <p
              className="komunikat komunikat--blad"
              key={aktualnyKomunikat.numer}
              role={aktualnyKomunikat.ogolny ? 'alert' : undefined}
            >
              {aktualnyKomunikat.tekst}
            </p>
          )}
        </div>

        <p className="vh" role="status">
          {ogloszenie}
        </p>

        <button
          className="przycisk przycisk-glowny przycisk--duzy zamowienie__wyslij"
          type="submit"
          data-testid="zloz-zamowienie"
          // `disabled` tylko do hydratacji; w trakcie wysyłki `aria-disabled`, żeby nie zgubić fokusu.
          disabled={!zamontowano}
          aria-disabled={wysylanie || undefined}
        >
          {wysylanie ? SKLADAM : 'Zamawiam i płacę'}
        </button>
        <p className="suma__uwaga zamowienie__dopisek">
          Zamówienie z obowiązkiem zapłaty. Kwotę potwierdzimy na następnej stronie i w e-mailu.
        </p>
      </div>
    </form>
  )
}
