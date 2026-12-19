/**
 * Stałe fragmenty stron, które sprzedawca zmienia w panelu (Ustawienia sklepu → Treści sklepu):
 * druk z pliku klienta, obszar wysyłki, hasło i podtytuł strony głównej, wstęp „Jak to działa”,
 * akapit „O pracowni” i liczba rzeczy drukowanych dziennie (termin wysyłki z kolejki).
 * Puste pole daje dzisiejszy tekst. Teksty są czystym tekstem — witryna wstawia je jako tekst
 * (React je escapuje), a walidacja w panelu nie przepuszcza znaczników HTML.
 * Czyste funkcje bez importów serwerowych.
 */
import type { Ustawienia } from './typy'

export type ObszarWysylki = 'polska' | 'polska-ue'

export interface TresciSklepu {
  /** false = sklep nie przyjmuje druku z pliku klienta: bez sekcji, menu i zdań w dokumentach. */
  drukZPliku: boolean
  wysylkaDo: ObszarWysylki
  /** Nagłówek strony głównej; null = opis sklepu albo `DOMYSLNE_HASLO`. */
  haslo: string | null
  /** Zdanie pod nagłówkiem; null = zdanie z Czasem realizacji. */
  podtytul: string | null
  /** Wstęp sekcji „Jak to działa”; null = `DOMYSLNY_WSTEP_JAK_TO_DZIALA`. */
  wstepJakToDziala: string | null
  /** Akapity sekcji „O pracowni”; pusta lista = bez sekcji. */
  oPracowni: string[]
  /** Ile rzeczy sprzedawca drukuje dziennie; null = termin wysyłki z kolejki wyłączony. */
  drukDziennie: number | null
}

/** Pola zakładki tak, jak przychodzą z bazy (stara baza może ich nie mieć). */
export interface SuroweTresci {
  drukZPliku?: boolean | null
  wysylkaDo?: string | null
  haslo?: string | null
  podtytul?: string | null
  wstepJakToDziala?: string | null
  oPracowni?: string | null
  drukDziennie?: number | null
}

export const DOMYSLNE_HASLO =
  'Rzeczy na biurko i do domu, drukowane na zamówienie w wybranym kolorze.'
export const DOMYSLNY_WSTEP_JAK_TO_DZIALA =
  'Nie trzymamy gotowych sztuk. Każda rzecz powstaje po zamówieniu, w kolorze, który wybierzesz.'

export const MAKS_HASLO = 120
export const MAKS_PODTYTUL = 240
export const MAKS_WSTEP = 300
export const MAKS_O_PRACOWNI = 1200
export const MAKS_DRUK_DZIENNIE = 1000

const tekstLubNull = (tekst: string | null | undefined): string | null => tekst?.trim() || null

/** Akapity oddzielone pustą linią, bez pustych. */
export function akapity(tekst: string | null | undefined): string[] {
  return (tekst ?? '')
    .split(/\n\s*\n/)
    .map((a) => a.trim())
    .filter(Boolean)
}

export function tresciZUstawien(surowe: SuroweTresci | null | undefined): TresciSklepu {
  const dziennie = surowe?.drukDziennie
  return {
    drukZPliku: surowe?.drukZPliku !== false,
    wysylkaDo: surowe?.wysylkaDo === 'polska-ue' ? 'polska-ue' : 'polska',
    haslo: tekstLubNull(surowe?.haslo),
    podtytul: tekstLubNull(surowe?.podtytul),
    wstepJakToDziala: tekstLubNull(surowe?.wstepJakToDziala),
    oPracowni: akapity(surowe?.oPracowni),
    drukDziennie:
      typeof dziennie === 'number' && Number.isInteger(dziennie) && dziennie >= 1 ? dziennie : null,
  }
}

/** Nagłówek strony głównej: hasło z panelu, potem opis sklepu, potem dzisiejszy tekst. */
export function hasloStrony(u: Pick<Ustawienia, 'opis' | 'tresci'>): string {
  return u.tresci.haslo || u.opis || DOMYSLNE_HASLO
}

/** Zdanie pod nagłówkiem: własne albo dzisiejsze z Czasem realizacji. */
export function podtytulStrony(u: Pick<Ustawienia, 'czasRealizacji' | 'tresci'>): string {
  const { odDni, doDni } = u.czasRealizacji
  return (
    u.tresci.podtytul ||
    `Każdą rzecz drukujemy po złożeniu zamówienia. Zwykle wysyłamy w ${odDni}–${doDni} dni roboczych.`
  )
}

export function wstepJakToDziala(tresci: TresciSklepu): string {
  return tresci.wstepJakToDziala || DOMYSLNY_WSTEP_JAK_TO_DZIALA
}

const ODNOSNIKI = [
  { adres: '/sklep', nazwa: 'Rzeczy' },
  { adres: '/#jak-to-dziala', nazwa: 'Jak to działa' },
  { adres: '/#wlasny-plik', nazwa: 'Druk z własnego pliku' },
  { adres: '/#pytania', nazwa: 'Pytania' },
] as const

/** Nawigacja nagłówka; bez druku z pliku — bez pozycji „Druk z własnego pliku”. */
export function odnosnikiNaglowka(drukZPliku: boolean): { adres: string; nazwa: string }[] {
  return ODNOSNIKI.filter((o) => drukZPliku || o.adres !== '/#wlasny-plik')
}

/** Zdanie regulaminu o obszarze wysyłki. Formularz zamówienia przyjmuje tylko adresy w Polsce. */
export function zdanieOObszarzeWysylki(obszar: ObszarWysylki): string {
  return obszar === 'polska-ue'
    ? 'Sklep wysyła zamówienia na terenie Polski. Wysyłkę do innych krajów Unii Europejskiej Sprzedawca ustala z Klientem w wiadomości — koszt i termin dostawy podaje przed zawarciem umowy.'
    : 'Sklep wysyła zamówienia na terenie Polski.'
}

/** Znacznik HTML (`<b>`, `</p>`, `<a href=…>`, `<!--`); samo „<” jak w „3 < 5” czy „<3” przechodzi. */
const ZNACZNIK_HTML = /<\/?[a-z][a-z0-9-]*(\s[^>]*)?\/?>|<!--/i

/** Walidacja pól tekstowych zakładki: tylko czysty tekst. */
export function walidujTekstBezHtml(wartosc: string | null | undefined): true | string {
  if (!wartosc) return true
  return ZNACZNIK_HTML.test(wartosc)
    ? 'Wpisz zwykły tekst, bez znaczników HTML (np. <b>). Sklep pokazuje go dokładnie tak, jak go wpiszesz.'
    : true
}

/**
 * Walidator pola tekstowego zakładki: długość i czysty tekst. Własny `validate` w Payload zastępuje
 * domyślny (z `maxLength`), więc limit sprawdzamy tu jeszcze raz.
 */
export function walidujKrotkiTekst(maks: number) {
  return (wartosc: string | null | undefined): true | string =>
    wartosc && wartosc.length > maks
      ? `Za długi tekst: najwyżej ${maks} znaków (teraz ${wartosc.length}).`
      : walidujTekstBezHtml(wartosc)
}

/** Walidacja „Czasu realizacji”: „Do” to liczba całkowita nie mniejsza niż „Od”. */
export function walidujZakresDni(
  odDni: number | null | undefined,
  doDni: number | null | undefined,
): true | string {
  if (doDni == null || !Number.isInteger(doDni) || doDni < 0) {
    return 'Podaj liczbę całkowitą dni roboczych.'
  }
  return odDni != null && doDni < odDni ? '„Do” nie może być mniejsze niż „Od”.' : true
}

/** Walidacja „Ile rzeczy drukujesz dziennie”: puste albo liczba całkowita 1…MAKS. */
export function walidujDrukDziennie(wartosc: number | null | undefined): true | string {
  if (wartosc == null) return true
  return Number.isInteger(wartosc) && wartosc >= 1 && wartosc <= MAKS_DRUK_DZIENNIE
    ? true
    : `Podaj liczbę całkowitą od 1 do ${MAKS_DRUK_DZIENNIE} albo zostaw pole puste.`
}
