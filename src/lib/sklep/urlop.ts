/**
 * Tryb przerwy (urlopu) z Ustawień sklepu → Przerwa. Jedna reguła dla paska w witrynie, koszyka,
 * strony zamówienia, pulpitu panelu i serwera, który odrzuca zamówienia (`skladanie.ts`).
 *
 * Przerwa trwa, dopóki przełącznik jest włączony i nie nadszedł dzień powrotu (liczony w czasie
 * polskim): w dniu powrotu tryb sam przestaje działać, bez zmiany w panelu. Bez daty powrotu
 * przerwa trwa do wyłączenia przełącznika.
 * Plik bez importów serwerowych — korzystają z niego też komponenty klienckie.
 */

export const STREFA_SKLEPU = 'Europe/Warsaw'
export const MAKS_DLUGOSC_KOMUNIKATU_URLOPU = 160
const DOMYSLNY_KOMUNIKAT = 'Mamy przerwę w pracowni.'
const WZOR_DNIA = /^\d{4}-\d{2}-\d{2}$/

/** Ustawienia przerwy w postaci dla witryny (bez nic nieznaczących pól, gdy przerwa wyłączona). */
export interface Urlop {
  /** Dzień powrotu „RRRR-MM-DD” w czasie polskim albo null (przerwa do wyłączenia). */
  powrot: string | null
  komunikat: string | null
  bezZamowien: boolean
}

/** Trwająca przerwa: co pokazać klientowi i czy przyjmować zamówienia. */
export interface StanUrlopu {
  komunikat: string
  /** Np. „20 grudnia 2026” albo null, gdy nie podano daty powrotu. */
  powrotOpis: string | null
  bezZamowien: boolean
}

/** Pola grupy `urlop` z globalu ustawień (kształt z `payload-types`, wszystko opcjonalne). */
export interface SuroweUstawieniaUrlopu {
  wlaczony?: boolean | null
  dataPowrotu?: string | null
  komunikat?: string | null
  wstrzymajZamowienia?: boolean | null
}

const formatDnia = new Intl.DateTimeFormat('en-CA', {
  timeZone: STREFA_SKLEPU,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** Dzień „RRRR-MM-DD” w czasie polskim dla podanej chwili. */
export function dzienWPolsce(chwila: Date): string {
  return formatDnia.format(chwila)
}

/** Dzisiejszy dzień w czasie polskim. */
export const dzisWPolsce = (): string => dzienWPolsce(new Date())

/** Ustawienia przerwy z globalu albo null, gdy przełącznik jest wyłączony. */
export function urlopZUstawien(surowe: SuroweUstawieniaUrlopu | null | undefined): Urlop | null {
  if (!surowe?.wlaczony) return null
  const data = surowe.dataPowrotu ? new Date(surowe.dataPowrotu) : null
  const powrot = data && !Number.isNaN(data.getTime()) ? dzienWPolsce(data) : null
  return {
    powrot,
    komunikat: surowe.komunikat?.trim() || null,
    bezZamowien: Boolean(surowe.wstrzymajZamowienia),
  }
}

/** „2026-12-20” → „20 grudnia 2026”. */
export function opisDnia(dzien: string): string {
  // Południe UTC to ten sam dzień w Polsce o każdej porze roku.
  return new Date(`${dzien}T12:00:00Z`).toLocaleDateString('pl-PL', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: STREFA_SKLEPU,
  })
}

/** Stan przerwy w podanym dniu („RRRR-MM-DD”, czas polski) albo null, gdy przerwy nie ma. */
export function stanUrlopu(urlop: Urlop | null, dzis: string): StanUrlopu | null {
  if (!urlop) return null
  if (urlop.powrot && WZOR_DNIA.test(dzis) && dzis >= urlop.powrot) return null
  return {
    komunikat: urlop.komunikat ?? DOMYSLNY_KOMUNIKAT,
    powrotOpis: urlop.powrot ? opisDnia(urlop.powrot) : null,
    bezZamowien: urlop.bezZamowien,
  }
}

/** Zdanie o powrocie do paska, np. „Wracamy 20 grudnia 2026.” albo null bez daty. */
export function zdanieOPowrocie(stan: StanUrlopu): string | null {
  return stan.powrotOpis ? `Wracamy ${stan.powrotOpis}.` : null
}

/** Komunikat dla klienta, gdy przerwa wstrzymuje zamówienia (koszyk, formularz, odpowiedź 400). */
export function komunikatWstrzymania(stan: StanUrlopu): string {
  const doKiedy = stan.powrotOpis ? ` do ${stan.powrotOpis}` : ''
  return `Sklep ma przerwę${doKiedy} i do tego czasu nie przyjmuje zamówień. Rzeczy w koszyku poczekają.`
}
