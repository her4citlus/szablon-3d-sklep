/**
 * Formularz zamówienia po stronie witryny: zamiana pól formularza na dane dla `POST /api/zamowienie`,
 * przypisanie błędów serwera do pól i szacunek sumy. Czyste funkcje bez importów serwerowych.
 *
 * Kwoty liczone tutaj są tylko podglądem dla klienta — zamówienie wycenia serwer z rekordów w bazie.
 */
import type { PozycjaKoszyka } from './koszyk'
import type { Dostawa, IdDokumentu } from './typy'
import type { BledyPol, DaneZamowienia } from '@/lib/zamowienie/schemat'

/** Pola formularza; nazwy to atrybuty `name` z docs/TESTY.md. */
export interface PolaZamowienia {
  email: string
  imie: string
  nazwisko: string
  telefon: string
  ulica: string
  kodPocztowy: string
  miasto: string
  dostawa: string
  punktOdbioru: string
  platnosc: string
  uwagi: string
  zgodaRegulamin: boolean
}

export type NazwaPola = keyof PolaZamowienia

/** Kolejność pól na stronie — według niej wybierane jest pierwsze błędne pole do fokusu. */
const KOLEJNOSC_POL: readonly NazwaPola[] = [
  'email',
  'telefon',
  'imie',
  'nazwisko',
  'ulica',
  'kodPocztowy',
  'miasto',
  'dostawa',
  'punktOdbioru',
  'platnosc',
  'uwagi',
  'zgodaRegulamin',
]

const POLE_ZE_SCIEZKI: Record<string, NazwaPola> = {
  email: 'email',
  'adres.imie': 'imie',
  'adres.nazwisko': 'nazwisko',
  'adres.telefon': 'telefon',
  'adres.ulica': 'ulica',
  'adres.kodPocztowy': 'kodPocztowy',
  'adres.miasto': 'miasto',
  dostawa: 'dostawa',
  'dostawa.klucz': 'dostawa',
  'dostawa.kodPunktu': 'punktOdbioru',
  platnosc: 'platnosc',
  'platnosc.dostawca': 'platnosc',
  uwagi: 'uwagi',
  zgody: 'zgodaRegulamin',
  'zgody.regulamin': 'zgodaRegulamin',
}

export const BRAK_PUNKTU = 'Podaj kod punktu odbioru, np. KRA01M.'

export interface KoszykDoZamowienia {
  id: IdDokumentu
  /** Sekret koszyka gościa; zalogowany klient go nie ma. */
  sekret?: string | null
}

const WZOR_SEKRETU = /^[a-f0-9]{40}$/
const PIEC_CYFR = /^\d{5}$/

/**
 * Kod pocztowy w formacie 00-000. Klawiatura numeryczna telefonu nie ma myślnika, więc pięć
 * samych cyfr dostaje go w środku; każda inna wartość wraca tylko przycięta (ocenia ją walidacja).
 */
export function normalizujKodPocztowy(kod: string): string {
  const przyciety = kod.trim()
  return PIEC_CYFR.test(przyciety) ? `${przyciety.slice(0, 2)}-${przyciety.slice(2)}` : przyciety
}

/**
 * Dane z formularza w kształcie kontraktu, ale przed walidacją: zgoda na regulamin może być jeszcze
 * niezaznaczona. Do `zlozZamowienie` idzie dopiero wynik `sprawdzDaneZamowienia`.
 */
export type DaneZFormularza = Omit<DaneZamowienia, 'zgody'> & {
  zgody: Omit<DaneZamowienia['zgody'], 'regulamin'> & { regulamin: boolean }
}

/**
 * Dane w kształcie kontraktu `DaneZamowienia`; ceny i pozycje serwer czyta sam z koszyka.
 * Kod punktu idzie tylko przy dostawie do punktu — pole jest wtedy widoczne; wartość wpisana
 * wcześniej i schowana po zmianie dostawy nie może blokować zamówienia niewidocznym błędem.
 */
export function daneZFormularza(
  pola: PolaZamowienia,
  koszyk: KoszykDoZamowienia,
  metody: readonly Dostawa[],
): DaneZFormularza {
  const sekret = koszyk.sekret && WZOR_SEKRETU.test(koszyk.sekret) ? koszyk.sekret : undefined
  const doPunktu = metody.some((m) => m.id === pola.dostawa && m.wymagaPunktu)
  return {
    koszyk: { id: koszyk.id, ...(sekret ? { sekret } : {}) },
    email: pola.email.trim(),
    adres: {
      imie: pola.imie,
      nazwisko: pola.nazwisko,
      ulica: pola.ulica,
      kodPocztowy: normalizujKodPocztowy(pola.kodPocztowy),
      miasto: pola.miasto,
      telefon: pola.telefon,
    },
    dostawa: { klucz: pola.dostawa ?? '', kodPunktu: doPunktu ? pola.punktOdbioru : '' },
    platnosc: { dostawca: pola.platnosc ?? '' },
    uwagi: pola.uwagi,
    // Niezaznaczona zgoda ma dać błąd walidacji, więc przekazujemy wartość z pola, nie stałe `true`.
    zgody: { regulamin: pola.zgodaRegulamin },
  }
}

export interface BledyFormularza {
  /** Błędy przypisane do pól, w kolejności pól na stronie. */
  pola: { pole: NazwaPola; komunikat: string }[]
  /** Komunikaty, których nie da się przypisać do pola (np. zły koszyk). */
  ogolne: string[]
}

/** Rozdziela błędy z walidacji albo z serwera (klucze jak `adres.kodPocztowy`) na pola formularza. */
export function bledyNaPola(bledy: BledyPol): BledyFormularza {
  const naPole = new Map<NazwaPola, string>()
  const ogolne: string[] = []
  for (const [sciezka, komunikat] of Object.entries(bledy)) {
    const pole = POLE_ZE_SCIEZKI[sciezka]
    if (!pole) {
      if (!ogolne.includes(komunikat)) ogolne.push(komunikat)
    } else if (!naPole.has(pole)) {
      naPole.set(pole, komunikat)
    }
  }
  return {
    pola: KOLEJNOSC_POL.filter((pole) => naPole.has(pole)).map((pole) => ({
      pole,
      komunikat: naPole.get(pole) as string,
    })),
    ogolne,
  }
}

/** Błąd, którego schemat nie zna: dostawa do punktu bez kodu punktu (serwer sprawdza to samo). */
export function bladPunktu(pola: PolaZamowienia, metody: readonly Dostawa[]): BledyPol {
  const metoda = metody.find((m) => m.id === pola.dostawa)
  return metoda?.wymagaPunktu && !pola.punktOdbioru.trim() ? { 'dostawa.kodPunktu': BRAK_PUNKTU } : {}
}

/** Koszt dostawy z progiem darmowej dostawy — ta sama reguła co na serwerze (próg od wartości produktów). */
export function kosztDostawy(
  kwotaPozycjiGrosze: number,
  cenaDostawyGrosze: number,
  darmowaOdGroszy: number | null | undefined,
): number {
  const jestProg = typeof darmowaOdGroszy === 'number' && darmowaOdGroszy >= 0
  return jestProg && kwotaPozycjiGrosze >= darmowaOdGroszy ? 0 : cenaDostawyGrosze
}

/**
 * Odcisk jednej próby zamówienia. Ten sam odcisk = to samo zamówienie, więc ponowienie po zerwanym
 * połączeniu idzie z tym samym kluczem idempotencji; zmiana danych albo koszyka daje nowy klucz.
 */
export function odciskProby(dane: DaneZFormularza, pozycje: readonly PozycjaKoszyka[]): string {
  return JSON.stringify([dane, pozycje.map((p) => [p.id, p.ilosc])])
}

/**
 * Czy po błędzie ogólnym zachować klucz idempotencji. Brak odpowiedzi (status 0) i błąd serwera
 * (5xx) nie mówią, czy zamówienie powstało — ponowienie z tym samym kluczem zwróci wtedy to samo
 * zamówienie zamiast odmowy „koszyk już zamówiony”. Odmowa 4xx zamyka próbę: następna dostaje nowy klucz.
 */
export function zachowajKluczPoBledzie(status: number): boolean {
  return status === 0 || status >= 500
}

/**
 * Adres strony płatności z odpowiedzi serwera. Przechodzi `https:` (operator płatności) oraz adres
 * w obrębie własnej strony (udawana bramka przy pracy lokalnej, także po `http:`). Odpada
 * `javascript:`, `data:` i obca strona bez szyfrowania.
 */
export function bezpiecznyAdresPlatnosci(adres: unknown, baza: string): string | null {
  if (typeof adres !== 'string' || adres.trim() === '') return null
  try {
    const url = new URL(adres, baza)
    if (url.protocol === 'https:') return url.href
    return url.protocol === 'http:' && url.origin === new URL(baza).origin ? url.href : null
  } catch {
    return null
  }
}

const WZOR_ADRESU_POTWIERDZENIA = /^\/zamowienie\/[\w-]+\?token=[\w.~%-]+$/

/**
 * Adres strony potwierdzenia z odpowiedzi serwera albo z pamięci karty: wyłącznie ścieżka
 * `/zamowienie/<id>?token=…` na tej samej stronie. Wszystko inne (pełny adres, `//host`, inne
 * parametry) odpada, więc przejście nigdy nie wyprowadzi klienta poza sklep.
 */
export function bezpiecznyAdresPotwierdzenia(adres: unknown): string | null {
  return typeof adres === 'string' && WZOR_ADRESU_POTWIERDZENIA.test(adres) ? adres : null
}

/** Komunikat serwera (409), gdy koszyk ma już zamówienie — np. drugie kliknięcie albo druga karta. */
export const KOMUNIKAT_KOSZYK_ZAMOWIONY = 'Ten koszyk został już zamówiony.'

/** Zdanie dla klienta do błędu ogólnego z `POST /api/zamowienie`; treść z serwera zostaje pierwsza. */
export function zdanieBledu(komunikat: string, status: number): string {
  if (status === 429) {
    return 'Za dużo prób złożenia zamówienia w krótkim czasie. Odczekaj kilka minut i spróbuj ponownie — wpisane dane zostają w formularzu.'
  }
  if (status === 409) {
    // O potwierdzeniu na e-mail mówimy tylko wtedy, gdy zamówienie z tego koszyka naprawdę powstało;
    // przy niedostępnym kolorze czy pustym koszyku to zdanie myliłoby klienta.
    const poZamowieniu =
      komunikat === KOMUNIKAT_KOSZYK_ZAMOWIONY
        ? ' Jeśli zamówienie zostało już złożone, potwierdzenie przyszło na Twój e-mail.'
        : ''
    return `${komunikat} Sprawdź koszyk i spróbuj ponownie.${poZamowieniu}`
  }
  return komunikat
}
