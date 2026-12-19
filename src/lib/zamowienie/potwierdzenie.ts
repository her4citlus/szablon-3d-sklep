/**
 * Treść e-maila po złożeniu zamówienia — potwierdzenie zawarcia umowy, które klient dostaje na
 * trwałym nośniku (art. 21 ust. 1 ustawy o prawach konsumenta). Wzór, nie porada prawna: zakres
 * informacji sprawdza prawnik sprzedawcy (lista kontrolna na pulpicie, punkt „Regulamin…”).
 *
 * W wiadomości są: zamówione produkty z cenami, koszt dostawy i kwota łączna, sposób płatności
 * i dostawy, termin wykonania, adres dostawy, dane sprzedawcy, pouczenie o prawie odstąpienia
 * (z odnośnikiem do wzoru formularza) i o reklamacjach oraz odnośniki do dokumentów sklepu.
 * Puste pola ustawień nie zostawiają pustych miejsc: zdanie znika albo brzmi ogólnie.
 * Czysta funkcja — testowana bez poczty i bazy.
 */
import { adresSprzedawcy, daneSprzedawcy } from '@/lib/sklep/sprzedawca'
import { dniSlownie } from '@/lib/sklep/dokumenty'
import { odmiana } from '@/lib/sklep/tekst'
import type { SklepWPoczcie } from '@/lib/poczta/sklep'
import { ETYKIETY_DOSTAWCY } from '@/panel/etykiety'
import type { Order } from '@/payload-types'

/** Adresy stron sklepu, do których odsyła e-mail (ścieżki względne). */
export const STRONY_DOKUMENTOW = {
  regulamin: '/regulamin',
  zwroty: '/zwroty',
  formularz: '/formularz-odstapienia',
  polityka: '/polityka-prywatnosci',
  kontakt: '/kontakt',
} as const

const DATA_ZAMOWIENIA = new Intl.DateTimeFormat('pl-PL', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Europe/Warsaw',
})

/** „14 grudnia 2026” z daty zamówienia; null przy złej dacie. */
export function dataZamowienia(iso: string | null | undefined): string | null {
  const data = iso ? new Date(iso) : null
  return data && !Number.isNaN(data.getTime()) ? DATA_ZAMOWIENIA.format(data) : null
}

const polacz = (czesci: (string | null | undefined)[], znak = ', '): string =>
  czesci
    .map((c) => c?.trim())
    .filter(Boolean)
    .join(znak)

/** Adres dostawy w jednej linii; null, gdy w zamówieniu nie ma żadnej jego części. */
export function adresDostawy(adres: Order['shippingAddress']): string | null {
  if (!adres) return null
  const osoba = polacz([adres.firstName, adres.lastName], ' ')
  const miejscowosc = polacz([adres.postalCode, adres.city], ' ')
  const telefon = adres.phone?.trim() ? `tel. ${adres.phone.trim()}` : null
  return polacz([osoba, adres.company, adres.addressLine1, adres.addressLine2, miejscowosc, telefon]) || null
}

/** Nazwy produktów z własnym napisem (bez powtórzeń). */
function produktyZNapisem(zamowienie: Order): string[] {
  const nazwy = (zamowienie.items ?? [])
    .filter((p) => p.napis?.trim())
    .map((p) => p.nazwa ?? 'Produkt')
  return [...new Set(nazwy)]
}

/** Zdanie o czasie realizacji z Ustawień; bez zakresu w Ustawieniach — nic. */
function linieWykonania(czas: SklepWPoczcie['czasRealizacji']): string[] {
  if (!czas) return []
  const zakres = czas.odDni === czas.doDni ? `${czas.odDni}` : `${czas.odDni}–${czas.doDni}`
  const dni = odmiana(czas.doDni, 'dzień roboczy', 'dni robocze', 'dni roboczych')
  return [
    `Druk i przygotowanie zamówienia trwa ${zakres} ${dni} od zaksięgowania płatności. Do tego dochodzi czas dostawy.`,
  ]
}

function linieDostawy(zamowienie: Order, czas: SklepWPoczcie['czasRealizacji']): string[] {
  const dostawa = zamowienie.dostawa
  const sposob = polacz([dostawa?.nazwa, dostawa?.kodPunktu ? `punkt ${dostawa.kodPunktu}` : null])
  const adres = adresDostawy(zamowienie.shippingAddress)
  return [
    'Dostawa i termin',
    ...(sposob ? [`Sposób dostawy: ${sposob}`] : []),
    ...(adres ? [`Dane do wysyłki: ${adres}`] : []),
    ...linieWykonania(czas),
  ]
}

function linieSprzedawcy(sklep: SklepWPoczcie): string[] {
  const kontakt = polacz([
    sklep.odpowiedzDo ? `e-mail: ${sklep.odpowiedzDo}` : null,
    sklep.telefon ? `telefon: ${sklep.telefon}` : null,
  ])
  const dane = sklep.sprzedawca ? daneSprzedawcy(sklep.sprzedawca) : null
  if (!dane && !kontakt) return []
  return ['Sprzedawca', ...(dane ? [dane] : []), ...(kontakt ? [kontakt] : [])]
}

/** Gdzie odesłać rzecz: adres do zwrotów, a bez niego adres sprzedawcy; null, gdy brak obu. */
function adresOdeslania(sklep: SklepWPoczcie): string | null {
  if (sklep.adresZwrotow) return sklep.adresZwrotow
  const adres = sklep.sprzedawca ? adresSprzedawcy(sklep.sprzedawca) : null
  return adres && sklep.sprzedawca ? `${sklep.sprzedawca.nazwa}, ${adres}` : null
}

function linieOdstapienia(zamowienie: Order, sklep: SklepWPoczcie, adresStrony: string): string[] {
  const gdzie = sklep.odpowiedzDo
    ? `na adres ${sklep.odpowiedzDo}`
    : `jednym ze sposobów ze strony ${adresStrony}${STRONY_DOKUMENTOW.kontakt}`
  const odeslanie = adresOdeslania(sklep)
  const napisy = produktyZNapisem(zamowienie)
  return [
    'Prawo odstąpienia od umowy',
    `Jeśli kupujesz jako konsument, możesz odstąpić od umowy bez podania przyczyny w ciągu ${dniSlownie(sklep.dniNaOdstapienie)} od otrzymania paczki. Wystarczy, że przed upływem tego terminu wyślesz oświadczenie ${gdzie}. Możesz użyć wzoru formularza: ${adresStrony}${STRONY_DOKUMENTOW.formularz} (nie musisz).`,
    `Rzecz odeślij w ciągu 14 dni od wysłania oświadczenia${odeslanie ? ` na adres: ${odeslanie}` : ''}. ${sklep.kosztOdeslania === 'sprzedawca' ? 'Koszt odesłania pokrywa Sprzedawca.' : 'Koszt odesłania pokrywasz Ty.'}`,
    'Pieniądze razem z kosztem najtańszej dostawy z oferty sklepu zwrócimy w ciągu 14 dni od otrzymania oświadczenia, tą samą metodą, którą zapłacono, chyba że wyraźnie zgodzisz się na inny sposób, który nie wiąże się dla Ciebie z kosztami. Zwrot może poczekać, aż rzecz do nas wróci albo pokażesz dowód jej odesłania.',
    ...(napisy.length > 0
      ? [
          `${napisy.length === 1 ? 'Produkt' : 'Produkty'} z własnym napisem (${napisy.join(', ')}) robimy według Twoich wskazań. Przy rzeczach wykonanych według wskazań klienta prawo odstąpienia od umowy może nie przysługiwać (art. 38 ust. 1 pkt 3 ustawy o prawach konsumenta). Szczegóły: ${adresStrony}${STRONY_DOKUMENTOW.zwroty}#wlasny-napis`,
        ]
      : []),
  ]
}

const linieReklamacji = (adresStrony: string): string[] => [
  'Reklamacje',
  `Sprzedawca odpowiada za zgodność rzeczy z umową, jeśli brak zgodności ujawni się w ciągu 2 lat od otrzymania rzeczy. Jak zgłosić reklamację: ${adresStrony}${STRONY_DOKUMENTOW.zwroty}#reklamacje`,
]

const linieDokumentow = (adresStrony: string): string[] => [
  'Dokumenty sklepu',
  `Regulamin: ${adresStrony}${STRONY_DOKUMENTOW.regulamin}`,
  `Zwroty i reklamacje: ${adresStrony}${STRONY_DOKUMENTOW.zwroty}`,
  `Wzór formularza odstąpienia od umowy: ${adresStrony}${STRONY_DOKUMENTOW.formularz}`,
  `Polityka prywatności: ${adresStrony}${STRONY_DOKUMENTOW.polityka}`,
]

export interface DanePotwierdzenia {
  zamowienie: Order
  sklep: SklepWPoczcie
  /** Adres strony bez ukośnika na końcu, np. „https://sklep.pl”. */
  adresStrony: string
  /** Link do strony zamówienia (z tokenem). */
  linkDoZamowienia: string
  /** Pozycje, kwoty i dane do przelewu — te same linie co w pozostałych e-mailach. */
  podsumowanie: string[]
  /** Zdanie o płatności (czeka na wpłatę / na potwierdzenie) i przewidywanej wysyłce. */
  stanPlatnosci: string[]
  /** Dane do przelewu z terminem wpłaty; pusta lista przy płatności online. */
  przelew: string[]
}

/** Wszystkie linie e-maila po złożeniu zamówienia. */
export function liniePotwierdzenia(dane: DanePotwierdzenia): string[] {
  const { zamowienie, sklep, adresStrony, linkDoZamowienia } = dane
  const kiedy = dataZamowienia(zamowienie.createdAt)
  const dostawca = zamowienie.platnosc?.dostawca
  const sprzedawca = linieSprzedawcy(sklep)
  return [
    'Dzień dobry,',
    '',
    `potwierdzamy przyjęcie zamówienia ${zamowienie.numer}${kiedy ? ` z ${kiedy} r.` : '.'} Tym potwierdzeniem zawieramy z Tobą umowę sprzedaży na warunkach z regulaminu sklepu.`,
    ...dane.stanPlatnosci,
    '',
    ...dane.podsumowanie,
    ...(dostawca ? [`Sposób płatności: ${ETYKIETY_DOSTAWCY[dostawca]}`] : []),
    ...(dane.przelew.length > 0 ? ['', ...dane.przelew] : []),
    '',
    ...linieDostawy(zamowienie, sklep.czasRealizacji),
    '',
    `Stan zamówienia: ${linkDoZamowienia}`,
    '',
    ...(sprzedawca.length > 0 ? [...sprzedawca, ''] : []),
    ...linieOdstapienia(zamowienie, sklep, adresStrony),
    '',
    ...linieReklamacji(adresStrony),
    '',
    ...linieDokumentow(adresStrony),
    '',
    'Jeśli masz pytania, odpisz na tę wiadomość.',
    '',
    sklep.nazwa,
  ]
}

