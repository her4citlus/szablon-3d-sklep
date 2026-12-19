'use client'

import { Button, toast } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'

import { NAZWY_PRZEWOZNIKOW } from '@/lib/sklep/sledzenie'
import { formatujCene } from '@/lib/sklep/waluta'
import { ETYKIETY_STATUSU, type StatusZamowienia } from '@/lib/zamowienie/statusy'
import { NAZWY_PRZEJSC } from '@/panel/etykiety'
import { sprawdzPrzesylke } from './przesylka'

type Props = {
  zamowienieId: number | string
  numer: string
  /** Kwota zamówienia w groszach — w pytaniu przed oznaczeniem wpłaty. */
  kwotaGrosze: number
  /** Stany, do których wolno przejść z obecnego (z tabeli przejść na serwerze). */
  dozwolone: readonly StatusZamowienia[]
  /** Płatność przelewem: „opłacone” zaznacza sprzedawca. Przy płatności online robi to operator. */
  czyPrzelew: boolean
  /** `pelny` — wszystkie dozwolone kroki (widok zamówienia); `skrot` — tylko następny (pulpit). */
  tryb?: 'pelny' | 'skrot'
}

/** Krok wymagający dodatkowego potwierdzenia albo danych przed wysłaniem. */
type Otwarty = 'wyslane' | 'anulowane' | 'oplacone' | null

const MAKS_DLUGOSC = 60
/**
 * Po zmianie stanu na pulpicie w tym samym miejscu pojawia się przycisk następnego kroku. Przez
 * tę chwilę przyciski są nieaktywne, żeby podwójne kliknięcie nie przeskoczyło dwóch stanów.
 */
const BLOKADA_PO_ZMIANIE_MS = 1500
/** Kliknięcie „Tak” szybciej niż w tym czasie od otwarcia pytania to drugie kliknięcie, nie decyzja. */
const CZAS_NA_DECYZJE_MS = 400

async function zmienStan(
  zamowienieId: number | string,
  tresc: Record<string, string>,
): Promise<{ ok: true } | { ok: false; komunikat: string }> {
  try {
    const odpowiedz = await fetch(
      `/api/panel/zamowienia/${encodeURIComponent(String(zamowienieId))}/przejscie`,
      {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(tresc),
      },
    )
    if (odpowiedz.ok) return { ok: true }
    const dane = (await odpowiedz.json().catch(() => null)) as { blad?: unknown } | null
    return {
      ok: false,
      komunikat:
        typeof dane?.blad === 'string'
          ? dane.blad
          : 'Nie udało się zmienić stanu zamówienia. Odśwież stronę i spróbuj ponownie.',
    }
  } catch {
    return {
      ok: false,
      komunikat: 'Brak połączenia ze sklepem. Sprawdź internet i spróbuj ponownie.',
    }
  }
}

export function AkcjeZamowienia({
  zamowienieId,
  numer,
  kwotaGrosze,
  dozwolone,
  czyPrzelew,
  tryb = 'pelny',
}: Props) {
  const router = useRouter()
  const idPol = useId()
  const [otwarty, setOtwarty] = useState<Otwarty>(null)
  const [wToku, setWToku] = useState(false)
  const [blad, setBlad] = useState<string | null>(null)
  const [przewoznik, setPrzewoznik] = useState('')
  const [numerPrzesylki, setNumerPrzesylki] = useState('')
  // Blokada drugiego wysłania nie może czekać na kolejne rysowanie (dwa Entery pod rząd).
  const wysylanie = useRef(false)
  const kontener = useRef<HTMLDivElement>(null)
  const poprzednioOtwarty = useRef<Otwarty>(null)
  const otwartoO = useRef(0)
  const blokada = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (blokada.current) clearTimeout(blokada.current)
    },
    [],
  )

  // Po otwarciu albo zamknięciu kroku kliknięty przycisk znika z ekranu — bez tego klawiatura
  // i czytnik ekranu zostają „nigdzie”. Przenosimy fokus na pierwsze pole lub przycisk kroku.
  useEffect(() => {
    if (poprzednioOtwarty.current === otwarty) return
    poprzednioOtwarty.current = otwarty
    kontener.current?.querySelector<HTMLElement>('input, button')?.focus()
  }, [otwarty])

  const kroki = dozwolone.filter((s) => s !== 'anulowane')
  const widoczne = tryb === 'skrot' ? kroki.slice(0, 1) : kroki
  const moznaAnulowac = tryb === 'pelny' && dozwolone.includes('anulowane')
  if (widoczne.length === 0 && !moznaAnulowac) return null

  const wykonaj = async (na: StatusZamowienia, dodatkowe: Record<string, string> = {}) => {
    if (wysylanie.current) return
    wysylanie.current = true
    setWToku(true)
    setBlad(null)
    const wynik = await zmienStan(zamowienieId, { na, ...dodatkowe })
    if (!wynik.ok) {
      setBlad(wynik.komunikat)
      setWToku(false)
      wysylanie.current = false
      return
    }
    if (tryb === 'pelny') {
      // Formularz zamówienia trzyma stare dane; pełne przeładowanie pokazuje stan z serwera
      // (nowy stan i wpis w historii są wtedy potwierdzeniem — komunikat by zniknął).
      window.location.reload()
      return
    }
    toast.success(`Zamówienie ${numer}: ${ETYKIETY_STATUSU[na].toLowerCase()}.`)
    setOtwarty(null)
    router.refresh()
    // Przyciski zostają nieaktywne jeszcze chwilę: na ich miejscu pojawia się następny krok.
    blokada.current = setTimeout(() => {
      setWToku(false)
      wysylanie.current = false
    }, BLOKADA_PO_ZMIANIE_MS)
  }

  // Czas kliknięcia bierzemy ze zdarzenia (`timeStamp`), nie z zegara w komponencie: oba
  // kliknięcia mierzy ta sama oś czasu przeglądarki, a komponent zostaje czysty.
  const otworz = (krok: Exclude<Otwarty, null>, chwila: number) => {
    otwartoO.current = chwila
    setOtwarty(krok)
  }

  /** Zatwierdzenie w pytaniu; drugie kliknięcie tuż po otwarciu pytania jest pomijane. */
  const zatwierdz = (na: StatusZamowienia, chwila: number) => {
    if (chwila - otwartoO.current < CZAS_NA_DECYZJE_MS) return
    void wykonaj(na)
  }

  const kliknij = (na: StatusZamowienia, chwila: number) => {
    setBlad(null)
    // Opłacenia nie da się cofnąć, a klient dostaje e-mail — zawsze pytamy o potwierdzenie.
    if (na === 'wyslane' || na === 'oplacone') return otworz(na, chwila)
    void wykonaj(na)
  }

  const wyslij = () => {
    // Ta sama reguła co na serwerze — komunikat od razu, bez wysyłania formularza.
    const sprawdzone = sprawdzPrzesylke({ przewoznik, numer: numerPrzesylki })
    if ('blad' in sprawdzone) return setBlad(sprawdzone.blad)
    void wykonaj('wyslane', {
      przewoznik: przewoznik.trim(),
      numerPrzesylki: numerPrzesylki.trim(),
    })
  }

  // Widok zamówienia siedzi wewnątrz formularza Payload, więc własnego <form> tu być nie może
  // (HTML nie pozwala zagnieżdżać formularzy). Enter w polu wysyła krok, a nie cały dokument.
  const enterWysyla = (zdarzenie: KeyboardEvent<HTMLInputElement>) => {
    // Enter zatwierdzający podpowiedź klawiatury (np. pisanie z akcentami) nie wysyła kroku.
    if (zdarzenie.key !== 'Enter' || zdarzenie.nativeEvent.isComposing) return
    zdarzenie.preventDefault()
    wyslij()
  }

  return (
    <div ref={kontener} className={`sklep-akcje sklep-akcje--${tryb}`}>
      {otwarty === null && (
        <div className="sklep-akcje__przyciski">
          {widoczne.map((na, i) => (
            <Button
              key={na}
              buttonStyle={i === 0 && tryb === 'pelny' ? 'primary' : 'secondary'}
              size={tryb === 'skrot' ? 'small' : 'medium'}
              disabled={wToku}
              onClick={(zdarzenie) => kliknij(na, zdarzenie.timeStamp)}
            >
              {NAZWY_PRZEJSC[na]}
            </Button>
          ))}
          {moznaAnulowac && (
            <Button
              buttonStyle="subtle"
              disabled={wToku}
              onClick={(zdarzenie) => {
                setBlad(null)
                otworz('anulowane', zdarzenie.timeStamp)
              }}
            >
              {NAZWY_PRZEJSC.anulowane}
            </Button>
          )}
        </div>
      )}

      {otwarty === 'wyslane' && (
        <div className="sklep-akcje__formularz" role="group" aria-label="Dane przesyłki">
          <p className="sklep-akcje__opis">
            Klient dostanie e-mail o wysyłce. Numer przesyłki możesz pominąć, ale z nim klient sam
            sprawdzi, gdzie jest paczka. Numer to co najmniej 6 liter, cyfr lub myślników.
          </p>
          <div className="sklep-akcje__pola">
            <label htmlFor={`${idPol}-przewoznik`}>
              Przewoźnik
              <input
                id={`${idPol}-przewoznik`}
                type="text"
                value={przewoznik}
                maxLength={MAKS_DLUGOSC}
                autoComplete="off"
                placeholder="np. InPost"
                list={`${idPol}-przewoznicy`}
                onChange={(e) => setPrzewoznik(e.target.value)}
                onKeyDown={enterWysyla}
              />
              {/* Znane nazwy dają klientowi odnośnik „Śledź przesyłkę” (`adresSledzenia`). */}
              <datalist id={`${idPol}-przewoznicy`}>
                {NAZWY_PRZEWOZNIKOW.map((nazwa) => (
                  <option key={nazwa} value={nazwa} />
                ))}
              </datalist>
            </label>
            <label htmlFor={`${idPol}-numer`}>
              Numer przesyłki
              <input
                id={`${idPol}-numer`}
                type="text"
                value={numerPrzesylki}
                maxLength={MAKS_DLUGOSC}
                autoComplete="off"
                onChange={(e) => setNumerPrzesylki(e.target.value)}
                onKeyDown={enterWysyla}
              />
            </label>
          </div>
          <div className="sklep-akcje__przyciski">
            <Button size={tryb === 'skrot' ? 'small' : 'medium'} disabled={wToku} onClick={wyslij}>
              {wToku ? 'Zapisuję…' : 'Oznacz jako wysłane i powiadom klienta'}
            </Button>
            <Button buttonStyle="subtle" disabled={wToku} onClick={() => setOtwarty(null)}>
              Wróć
            </Button>
          </div>
        </div>
      )}

      {otwarty === 'anulowane' && (
        <div className="sklep-akcje__formularz" role="group" aria-label="Potwierdzenie anulowania">
          <p className="sklep-akcje__opis">
            {/* Przywrócenie wymaga znacznika wpłaty, który zapisuje tylko webhook operatora
                (`czyMoznaPrzywrocic`); przelew nie ma webhooka. */}
            {czyPrzelew
              ? 'Anulowania nie da się cofnąć.'
              : 'Anulowania nie cofniesz — chyba że operator płatności zgłosi potem wpłatę; wtedy przywrócisz zamówienie do „Opłacone”.'}{' '}
            Klient dostanie e-mail o anulowaniu. Jeśli już zapłacił, zwrot pieniędzy robisz osobno —
            w banku albo u operatora płatności.
          </p>
          <div className="sklep-akcje__przyciski">
            <Button
              buttonStyle="error"
              disabled={wToku}
              onClick={(zdarzenie) => zatwierdz('anulowane', zdarzenie.timeStamp)}
            >
              {wToku ? 'Anuluję…' : 'Tak, anuluj zamówienie'}
            </Button>
            <Button buttonStyle="subtle" disabled={wToku} onClick={() => setOtwarty(null)}>
              Nie anuluj
            </Button>
          </div>
        </div>
      )}

      {otwarty === 'oplacone' && (
        <div className="sklep-akcje__formularz" role="group" aria-label="Potwierdzenie wpłaty">
          <p className="sklep-akcje__pytanie">
            Potwierdzasz, że wpłata {formatujCene(kwotaGrosze)} za {numer} jest na koncie?
          </p>
          <p className="sklep-akcje__opis">
            {czyPrzelew
              ? 'Sprawdź w banku kwotę i tytuł przelewu. Klient dostanie e-mail, że płatność przyjęta. Tego kroku nie da się cofnąć.'
              : 'To zamówienie jest opłacane online — operator płatności sam oznaczy je jako opłacone, gdy dostanie pieniądze. Zaznacz ręcznie tylko wtedy, gdy widzisz wpłatę na swoim koncie. Tego kroku nie da się cofnąć.'}
          </p>
          <div className="sklep-akcje__przyciski">
            <Button
              disabled={wToku}
              onClick={(zdarzenie) => zatwierdz('oplacone', zdarzenie.timeStamp)}
            >
              {wToku ? 'Zapisuję…' : 'Tak, wpłata jest na koncie'}
            </Button>
            <Button buttonStyle="subtle" disabled={wToku} onClick={() => setOtwarty(null)}>
              Wróć
            </Button>
          </div>
        </div>
      )}

      {blad && (
        <p className="sklep-akcje__blad" role="alert">
          {blad}
        </p>
      )}
    </div>
  )
}
