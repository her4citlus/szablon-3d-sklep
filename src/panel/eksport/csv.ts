/**
 * Eksport zamówień do CSV dla Excela i LibreOffice: separator średnik, UTF-8 z BOM, koniec wiersza CRLF.
 * Czyste funkcje — bez dostępu do bazy (zapytanie robi `../endpointy.ts`).
 *
 * Ochrona przed wstrzyknięciem formuł: komórka zaczynająca się od `=`, `+`, `-`, `@`, tabulatora
 * albo powrotu karetki dostaje apostrof na początku, więc arkusz traktuje ją jako tekst
 * (dane klienta — imię, uwagi, adres — nie mogą uruchomić formuły u sprzedawcy).
 */
import { ETYKIETY_STATUSU, czyStatusZamowienia } from '@/lib/zamowienie/statusy'
import type { Order } from '@/payload-types'
import { ETYKIETY_DOSTAWCY } from '@/panel/etykiety'
import { napisyTekstem } from './napisyCsv'

export const BOM = '\uFEFF'
const SEPARATOR = ';'
const KONIEC_WIERSZA = '\r\n'
const POCZATEK_FORMULY = /^[=+\-@\t\r]/
/** Numer telefonu z plusem („+48 600 100 200”) to same cyfry — nie jest formułą. */
const NUMER_Z_PLUSEM = /^\+\d[\d ]*$/
/** Sklep działa w Polsce: daty w pliku i granice dni liczymy w czasie polskim, nie serwera. */
export const STREFA_SKLEPU = 'Europe/Warsaw'

/** Jedna komórka: bez formuł, bez łamania wiersza, zawsze w cudzysłowie. */
export function komorkaCsv(wartosc: string | number | null | undefined): string {
  const tekst = String(wartosc ?? '')
    .replace(/\r\n|\r|\n/g, ' ')
    .trim()
  const formula = POCZATEK_FORMULY.test(tekst) && !NUMER_Z_PLUSEM.test(tekst)
  const bezpieczny = formula ? `'${tekst}` : tekst
  return `"${bezpieczny.replace(/"/g, '""')}"`
}

export function wierszCsv(komorki: readonly (string | number | null | undefined)[]): string {
  return komorki.map(komorkaCsv).join(SEPARATOR)
}

/** Kwota w złotych z przecinkiem („119,00”) — Excel w polskich ustawieniach czyta ją jako liczbę. */
export function kwotaCsv(grosze: number | null | undefined): string {
  if (typeof grosze !== 'number' || !Number.isFinite(grosze)) return ''
  return (Math.round(grosze) / 100).toFixed(2).replace('.', ',')
}

const formatDatyCsv = new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: STREFA_SKLEPU,
})

/** „2026-12-12 21:05” w czasie polskim; pusty tekst dla braku daty. */
export function dataCsv(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const czesci = Object.fromEntries(formatDatyCsv.formatToParts(d).map((c) => [c.type, c.value]))
  return `${czesci.year}-${czesci.month}-${czesci.day} ${czesci.hour}:${czesci.minute}`
}

/** Przesunięcie strefy sklepu względem UTC (w ms) w podanej chwili. */
function przesuniecieStrefy(chwila: Date): number {
  const czesci = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hourCycle: 'h23',
      timeZone: STREFA_SKLEPU,
    })
      .formatToParts(chwila)
      .map((c) => [c.type, Number(c.value)]),
  )
  const lokalnie = Date.UTC(
    czesci.year ?? 0,
    (czesci.month ?? 1) - 1,
    czesci.day ?? 1,
    czesci.hour ?? 0,
    czesci.minute ?? 0,
    czesci.second ?? 0,
  )
  return lokalnie - Math.floor(chwila.getTime() / 1000) * 1000
}

/**
 * Początek dnia „RRRR-MM-DD” w czasie polskim jako chwila UTC. Zmiana czasu wypada o 2–3 w nocy,
 * więc przesunięcie o północy UTC tego dnia jest takie samo jak o północy w Polsce.
 */
export function poczatekDniaSklepu(dzien: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dzien)
  if (!m) return null
  const [rok, miesiac, dzienMiesiaca] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const polnocUtc = new Date(Date.UTC(rok, miesiac - 1, dzienMiesiaca))
  // 2026-02-31 przetoczyłoby się na marzec — taką datę odrzucamy.
  if (polnocUtc.getUTCMonth() !== miesiac - 1 || polnocUtc.getUTCDate() !== dzienMiesiaca)
    return null
  return new Date(polnocUtc.getTime() - przesuniecieStrefy(polnocUtc))
}

export const NAGLOWKI_CSV = [
  'Numer',
  'Data złożenia',
  'Stan',
  'Imię i nazwisko',
  'E-mail',
  'Telefon',
  'Ulica',
  'Kod pocztowy',
  'Miasto',
  'Sposób dostawy',
  'Punkt odbioru',
  'Sposób płatności',
  'Opłacono',
  'Produkty (zł)',
  'Dostawa (zł)',
  'Kod na darmową dostawę',
  'Ulga na dostawie (zł)',
  'Razem (zł)',
  'Pozycje',
  'Napisy na wydrukach',
  'Przewoźnik',
  'Numer przesyłki',
  'Wysłano',
  'Uwagi klienta',
] as const

function pozycjeTekstem(zamowienie: Order): string {
  return (zamowienie.items ?? [])
    .map((p) => {
      const cechy = [p.kolor, p.rozmiar].filter(Boolean).join(', ')
      return `${p.quantity} × ${p.nazwa ?? 'Produkt'}${cechy ? ` (${cechy})` : ''}`
    })
    .join(' | ')
}

export function wierszZamowienia(zamowienie: Order): string {
  const adres = zamowienie.shippingAddress
  const dostawca = zamowienie.platnosc?.dostawca
  return wierszCsv([
    zamowienie.numer,
    dataCsv(zamowienie.createdAt),
    czyStatusZamowienia(zamowienie.status)
      ? ETYKIETY_STATUSU[zamowienie.status]
      : zamowienie.status,
    [adres?.firstName, adres?.lastName].filter(Boolean).join(' '),
    zamowienie.customerEmail,
    adres?.phone,
    adres?.addressLine1,
    adres?.postalCode,
    adres?.city,
    zamowienie.dostawa?.nazwa,
    zamowienie.dostawa?.kodPunktu,
    dostawca ? ETYKIETY_DOSTAWCY[dostawca] : '',
    dataCsv(zamowienie.platnosc?.potwierdzonoO),
    kwotaCsv(zamowienie.kwotaPozycji),
    kwotaCsv(zamowienie.kwotaDostawy),
    zamowienie.kodRabatowy?.kod,
    kwotaCsv(zamowienie.kodRabatowy?.kod ? zamowienie.kodRabatowy.ulgaGrosze : null),
    kwotaCsv(zamowienie.amount),
    pozycjeTekstem(zamowienie),
    napisyTekstem(zamowienie),
    zamowienie.przesylka?.przewoznik,
    zamowienie.przesylka?.numer,
    dataCsv(zamowienie.przesylka?.wyslanoO),
    zamowienie.uwagi,
  ])
}

/** Cały plik: BOM, wiersz nagłówków i po jednym wierszu na zamówienie. */
export function zamowieniaDoCsv(zamowienia: readonly Order[]): string {
  const wiersze = [wierszCsv(NAGLOWKI_CSV), ...zamowienia.map(wierszZamowienia)]
  return `${BOM}${wiersze.join(KONIEC_WIERSZA)}${KONIEC_WIERSZA}`
}
