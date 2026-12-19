'use client'

import { ChevronDown } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'

import { Ikona } from '@/components/sklep/Ikona'
import { Pole, ZDANIE_O_WYMAGANYCH } from '@/components/sklep/konto/Pole'
import { useFokusPoRenderze, useWysylka, useZamontowano } from '@/components/sklep/wysylka'
import type { KolorDoWyboru } from '@/lib/drukZPliku/dane'
import {
  sprawdzPolaZapytania,
  type BledyZapytania,
  type PoleZapytania,
} from '@/lib/drukZPliku/formularz'
import {
  ADRES_ENDPOINTU,
  KOLOR_DOWOLNY,
  MAKS_PLIK_BAJTY,
  MAKS_SZTUK,
  MAKS_UWAG,
  MIN_SZTUK,
  POLA_FORMULARZA,
  megabajty,
} from '@/lib/drukZPliku/stale'

interface PolaFormularza {
  plik: FileList | null
  kolor: string
  ilosc: string
  uwagi: string
  imie: string
  email: string
  zgoda: boolean
  strona: string
}

const KOLEJNOSC: PoleZapytania[] = ['plik', 'kolor', 'ilosc', 'uwagi', 'imie', 'email', 'zgoda']
const POPRAW_POLA = 'Popraw zaznaczone pola i wyślij zapytanie jeszcze raz.'
const WYSYLAM = 'Wysyłam plik i zapytanie…'
const BEZ_POLACZENIA = 'Nie udało się wysłać zapytania. Sprawdź internet i spróbuj ponownie.'

/** Ten sam pierwszy próg co na serwerze: rozszerzenie i rozmiar (zawartość sprawdza serwer). */
function bladPliku(pliki: FileList | null): string | null {
  const plik = pliki?.[0]
  if (!plik) return 'Wybierz plik STL lub 3MF.'
  if (!/\.(stl|3mf)$/i.test(plik.name))
    return 'Przyjmujemy tylko pliki STL i 3MF (rozszerzenie .stl albo .3mf).'
  if (plik.size === 0) return 'Plik jest pusty.'
  if (plik.size > MAKS_PLIK_BAJTY)
    return `Plik jest za duży. Limit to ${megabajty(MAKS_PLIK_BAJTY)}.`
  return null
}

type Wynik =
  | { rodzaj: 'przyjete'; komunikat: string }
  | { rodzaj: 'bledy'; komunikat: string; bledy: BledyZapytania }
  | { rodzaj: 'blad'; komunikat: string }

async function wyslijZapytanie(dane: FormData): Promise<Wynik> {
  try {
    const odpowiedz = await fetch(ADRES_ENDPOINTU, {
      method: 'POST',
      body: dane,
      credentials: 'same-origin',
    })
    const tresc = (await odpowiedz.json().catch(() => null)) as
      | (Partial<Wynik> & {
          bledy?: BledyZapytania
        })
      | null
    const komunikat = typeof tresc?.komunikat === 'string' ? tresc.komunikat : BEZ_POLACZENIA
    if (odpowiedz.ok && tresc?.rodzaj === 'przyjete') return { rodzaj: 'przyjete', komunikat }
    if (tresc?.rodzaj === 'bledy' && tresc.bledy)
      return { rodzaj: 'bledy', komunikat, bledy: tresc.bledy }
    if (odpowiedz.status === 413) {
      return {
        rodzaj: 'bledy',
        komunikat,
        bledy: { plik: `Plik jest za duży. Limit to ${megabajty(MAKS_PLIK_BAJTY)}.` },
      }
    }
    return { rodzaj: 'blad', komunikat }
  } catch {
    return { rodzaj: 'blad', komunikat: BEZ_POLACZENIA }
  }
}

interface Props {
  kolory: KolorDoWyboru[]
}

/**
 * Formularz „Druk z Twojego pliku”: plik STL/3MF, kolor, liczba sztuk, uwagi, imię, e-mail i zgoda.
 * Dostępność jak w formularzu zamówienia: etykiety, błędy przy polach (`aria-invalid` +
 * `aria-describedby`), fokus na pierwszym błędzie, ogólny błąd jako alert, stan wysyłki w `role=status`.
 */
export function FormularzDruku({ kolory }: Props) {
  const zamontowano = useZamontowano()
  const { register, handleSubmit, setFocus, reset } = useForm<PolaFormularza>({
    defaultValues: {
      plik: null,
      kolor: '',
      ilosc: '1',
      uwagi: '',
      imie: '',
      email: '',
      zgoda: false,
      strona: '',
    },
  })
  const ustawFokus = useFokusPoRenderze(setFocus)
  const [bledy, setBledy] = useState<BledyZapytania>({})
  const [komunikat, setKomunikat] = useState<{ tekst: string; ogolny: boolean } | null>(null)
  // Licznik w stanie, nie w refie: obsługa wysyłki powstaje w renderze (`handleSubmit(...)`),
  // więc nie może dotykać refów. Nowy numer = nowy `key` = komunikat ogłoszony od nowa.
  const [numerKomunikatu, setNumerKomunikatu] = useState(0)
  const [wysylanie, setWysylanie] = useState(false)
  const [przyjete, setPrzyjete] = useState<string | null>(null)
  const potwierdzenie = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (przyjete) potwierdzenie.current?.focus()
  }, [przyjete])

  const pokaz = (tekst: string, ogolny: boolean) => {
    setNumerKomunikatu((numer) => numer + 1)
    setKomunikat({ tekst, ogolny })
  }

  function pokazBledy(nowe: BledyZapytania, tekst: string) {
    setBledy(nowe)
    pokaz(tekst, false)
    const pierwsze = KOLEJNOSC.find((pole) => nowe[pole])
    if (pierwsze) ustawFokus(pierwsze)
  }

  /** Rejestracja pola: zmiana wartości zdejmuje błąd tego pola. */
  const pole = (nazwa: PoleZapytania) =>
    register(nazwa, {
      onChange: () => {
        if (!bledy[nazwa]) return
        const pozostale = { ...bledy, [nazwa]: undefined }
        setBledy(pozostale)
        if (!Object.values(pozostale).some(Boolean)) setKomunikat(null)
      },
    })

  const wyslij = useWysylka(
    handleSubmit(async (pola) => {
      setKomunikat(null)
      const sprawdzone = sprawdzPolaZapytania(
        pola,
        kolory.map((k) => k.id),
      )
      const zPliku = bladPliku(pola.plik)
      const lokalne: BledyZapytania = {
        ...(zPliku ? { plik: zPliku } : {}),
        ...(sprawdzone.ok ? {} : sprawdzone.bledy),
      }
      if (Object.keys(lokalne).length > 0) {
        pokazBledy(lokalne, POPRAW_POLA)
        return
      }
      setBledy({})
      const dane = new FormData()
      dane.append(POLA_FORMULARZA.plik, pola.plik![0]!)
      dane.append(POLA_FORMULARZA.kolor, pola.kolor)
      dane.append(POLA_FORMULARZA.ilosc, pola.ilosc)
      dane.append(POLA_FORMULARZA.uwagi, pola.uwagi)
      dane.append(POLA_FORMULARZA.imie, pola.imie)
      dane.append(POLA_FORMULARZA.email, pola.email)
      dane.append(POLA_FORMULARZA.zgoda, pola.zgoda ? 'tak' : '')
      dane.append(POLA_FORMULARZA.pulapka, pola.strona)
      setWysylanie(true)
      const wynik = await wyslijZapytanie(dane)
      setWysylanie(false)
      if (wynik.rodzaj === 'przyjete') {
        reset()
        setPrzyjete(wynik.komunikat)
        return
      }
      if (wynik.rodzaj === 'bledy') {
        pokazBledy(wynik.bledy, wynik.komunikat || POPRAW_POLA)
        return
      }
      pokaz(wynik.komunikat, true)
    }),
  )

  if (przyjete) {
    return (
      <div className="komunikat" role="status">
        <h2 className="zamowienie__naglowek" ref={potwierdzenie} tabIndex={-1}>
          Zapytanie wysłane
        </h2>
        <p>{przyjete}</p>
        <p>
          <button className="odnosnik" type="button" onClick={() => setPrzyjete(null)}>
            Wyślij kolejny plik
          </button>
        </p>
      </div>
    )
  }

  const opis = (id: string, nazwa: PoleZapytania, podpowiedz?: string) =>
    bledy[nazwa] ? `${id}-blad` : podpowiedz ? `${id}-podpowiedz` : undefined

  return (
    <form
      className="formularz"
      method="post"
      onSubmit={wyslij}
      noValidate
      aria-busy={wysylanie || undefined}
    >
      <p className="formularz__podpowiedz">{ZDANIE_O_WYMAGANYCH}</p>

      <div className="formularz__pole">
        <label className="formularz__etykieta" htmlFor="druk-plik">
          Plik modelu (STL lub 3MF)
        </label>
        <input
          className="pole-tekst"
          id="druk-plik"
          type="file"
          accept=".stl,.3mf"
          aria-required="true"
          aria-invalid={bledy.plik ? true : undefined}
          aria-describedby={opis('druk-plik', 'plik', 'tak')}
          {...pole('plik')}
        />
        {bledy.plik ? (
          <p className="formularz__blad" id="druk-plik-blad">
            {bledy.plik}
          </p>
        ) : (
          <p className="formularz__podpowiedz" id="druk-plik-podpowiedz">
            Jeden plik, do {megabajty(MAKS_PLIK_BAJTY)}. Plik zobaczy tylko obsługa sklepu.
          </p>
        )}
      </div>

      <div className="formularz__rzad">
        <div className="formularz__pole">
          <label className="formularz__etykieta" htmlFor="druk-kolor">
            Materiał i kolor
          </label>
          <div className="pole-wybor">
            <select
              className="pole-tekst"
              id="druk-kolor"
              aria-required="true"
              aria-invalid={bledy.kolor ? true : undefined}
              aria-describedby={opis('druk-kolor', 'kolor')}
              {...pole('kolor')}
            >
              <option value="">Wybierz…</option>
              {kolory.map((kolor) => (
                <option key={kolor.id} value={kolor.id}>
                  {kolor.nazwa}
                </option>
              ))}
              <option value={KOLOR_DOWOLNY}>Bez znaczenia — doradźcie</option>
            </select>
            <Ikona znak={ChevronDown} />
          </div>
          {bledy.kolor && (
            <p className="formularz__blad" id="druk-kolor-blad">
              {bledy.kolor}
            </p>
          )}
        </div>
        <Pole
          id="druk-ilosc"
          etykieta="Liczba sztuk"
          type="number"
          inputMode="numeric"
          min={MIN_SZTUK}
          max={MAKS_SZTUK}
          step={1}
          wymagane
          rejestracja={pole('ilosc')}
          blad={bledy.ilosc}
          podpowiedz={`Od ${MIN_SZTUK} do ${MAKS_SZTUK}.`}
        />
      </div>

      <div className="formularz__pole">
        <label className="formularz__etykieta" htmlFor="druk-uwagi">
          Uwagi
          <span className="formularz__opcjonalne"> (opcjonalnie)</span>
        </label>
        <textarea
          className="pole-tekst"
          id="druk-uwagi"
          rows={4}
          maxLength={MAKS_UWAG}
          aria-invalid={bledy.uwagi ? true : undefined}
          aria-describedby={opis('druk-uwagi', 'uwagi', 'tak')}
          {...pole('uwagi')}
        />
        {bledy.uwagi ? (
          <p className="formularz__blad" id="druk-uwagi-blad">
            {bledy.uwagi}
          </p>
        ) : (
          <p className="formularz__podpowiedz" id="druk-uwagi-podpowiedz">
            Np. skala, wypełnienie, termin. Do {MAKS_UWAG} znaków.
          </p>
        )}
      </div>

      <div className="formularz__rzad">
        <Pole
          id="druk-imie"
          etykieta="Imię"
          autoComplete="given-name"
          wymagane
          rejestracja={pole('imie')}
          blad={bledy.imie}
        />
        <Pole
          id="druk-email"
          etykieta="E-mail"
          type="email"
          autoComplete="email"
          wymagane
          rejestracja={pole('email')}
          blad={bledy.email}
          podpowiedz="Na ten adres wyślemy wycenę."
        />
      </div>

      {/* Pole-pułapka na boty: niewidoczne i pominięte przez czytniki ekranu i klawiaturę. */}
      <div className="vh" aria-hidden="true">
        <label htmlFor="druk-strona">Strona internetowa</label>
        <input
          id="druk-strona"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          {...register('strona')}
        />
      </div>

      <div className="zgoda">
        <label className="zgoda__etykieta">
          <input
            className="zgoda__znak"
            type="checkbox"
            aria-required="true"
            aria-invalid={bledy.zgoda ? true : undefined}
            aria-describedby={bledy.zgoda ? 'druk-zgoda-blad' : undefined}
            {...pole('zgoda')}
          />
          <span>
            Zgadzam się na przetwarzanie moich danych i pliku w celu przygotowania wyceny.
          </span>
        </label>
        <p className="formularz__podpowiedz">
          Zasady są w{' '}
          <Link
            className="odnosnik"
            href="/polityka-prywatnosci"
            target="_blank"
            rel="noopener noreferrer"
          >
            polityce prywatności
          </Link>
          <span className="vh"> (odnośnik otwiera się w nowej karcie)</span>. Plik i dane usuwamy po
          zakończeniu sprawy.
        </p>
        {bledy.zgoda && (
          <p className="formularz__blad" id="druk-zgoda-blad">
            {bledy.zgoda}
          </p>
        )}
      </div>

      {komunikat && (
        <p
          className="komunikat komunikat--blad"
          key={numerKomunikatu}
          role={komunikat.ogolny ? 'alert' : undefined}
        >
          {komunikat.tekst}
        </p>
      )}
      <p className="vh" role="status">
        {wysylanie ? WYSYLAM : ''}
      </p>

      <div className="formularz__akcje">
        <button
          className="przycisk przycisk-glowny przycisk--duzy"
          type="submit"
          disabled={!zamontowano}
          aria-disabled={wysylanie || undefined}
        >
          {wysylanie ? WYSYLAM : 'Wyślij zapytanie o wycenę'}
        </button>
      </div>
    </form>
  )
}
