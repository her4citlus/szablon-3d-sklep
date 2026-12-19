/**
 * Dane sklepu do e-maili: nazwa sklepu z Ustawień (zmienna `SITE_NAME` z `.env` zostaje tylko
 * zapasem, gdy pole w Ustawieniach jest puste), adres do odpowiedzi (Reply-To) i dane sprzedawcy
 * do potwierdzenia zamówienia. Global czytamy z pominięciem kontroli dostępu i każde pole
 * sprawdzamy osobno — e-mail nie może się wywrócić na brakującym polu ustawień.
 */
import type { Payload } from 'payload'

import { adresNadawcy } from '@/lib/poczta/adapter'
import { MIN_DNI_NA_ODSTAPIENIE } from '@/lib/sklep/stale'
import type { Sprzedawca } from '@/lib/sklep/typy'

export interface SklepWPoczcie {
  /** Nazwa sklepu z Ustawień, a bez niej `SITE_NAME` albo „Sklep”. */
  nazwa: string
  /** E-mail kontaktowy sklepu, na który klient może odpisać; null, gdy brak albo przykładowy. */
  odpowiedzDo: string | null
  telefon: string | null
  /** Dane sprzedawcy; null, gdy nie podano imienia i nazwiska ani nazwy firmy. */
  sprzedawca: Sprzedawca | null
  dniNaOdstapienie: number
  kosztOdeslania: 'klient' | 'sprzedawca'
  /** Własny adres do zwrotów z Ustawień albo null (wtedy adres sprzedawcy). */
  adresZwrotow: string | null
  /** Czas realizacji w dniach roboczych; null, gdy w Ustawieniach brak poprawnego zakresu. */
  czasRealizacji: { odDni: number; doDni: number } | null
}

/** Nazwa ze zmiennej `SITE_NAME` — tylko gdy w Ustawieniach nie ma nazwy sklepu. */
export const nazwaZapasowa = (): string => process.env.SITE_NAME?.trim() || 'Sklep'

/**
 * Domeny zastrzeżone do przykładów i testów (RFC 2606, RFC 6761) oraz sieci lokalnej — poczta na
 * nie nie dochodzi. Zasiew wpisuje `kontakt@example.com` jako e-mail kontaktowy sklepu.
 */
const DOMENY_PRZYKLADOWE = ['example.com', 'example.net', 'example.org']
const KONCOWKI_PRZYKLADOWE = ['test', 'example', 'invalid', 'localhost', 'local']

/** Czy adres e-mail jest przykładowy (nie dojdzie). Pusty adres to „brak”, nie przykład. */
export function czyEmailPrzykladowy(adres: string | null | undefined): boolean {
  const domena = adres?.trim().toLowerCase().split('@')[1]
  if (!domena) return false
  const pasuje = (wzor: string) => domena === wzor || domena.endsWith(`.${wzor}`)
  return DOMENY_PRZYKLADOWE.some(pasuje) || KONCOWKI_PRZYKLADOWE.some(pasuje)
}

// Sam adres, bez spacji, przecinków i nawiasów: wpis z panelu nie dopisze drugiego odbiorcy.
const WZOR_ADRESU = /^[^\s@<>",;()]+@[^\s@<>",;()]+\.[^\s@<>",;()]+$/

const tekst = (wartosc: unknown): string | null =>
  typeof wartosc === 'string' && wartosc.trim() ? wartosc.trim() : null

function sprzedawcaZUstawien(dane: unknown): Sprzedawca | null {
  const s = (dane && typeof dane === 'object' ? dane : {}) as Record<string, unknown>
  const nazwa = tekst(s.nazwa)
  if (!nazwa) return null
  return {
    nazwa,
    nip: tekst(s.nip)?.replace(/[^0-9]/g, '') || null,
    ulica: tekst(s.ulica),
    kodPocztowy: tekst(s.kodPocztowy),
    miasto: tekst(s.miasto),
  }
}

function czasZUstawien(dane: unknown): SklepWPoczcie['czasRealizacji'] {
  const c = (dane && typeof dane === 'object' ? dane : {}) as Record<string, unknown>
  const { odDni, doDni } = c
  if (typeof odDni !== 'number' || typeof doDni !== 'number' || odDni < 1 || doDni < odDni) return null
  return { odDni, doDni }
}

/** Adres do Reply-To: poprawny, własny adres sprzedawcy; inaczej null. */
export function adresOdpowiedzi(email: unknown): string | null {
  const adres = tekst(email)
  if (!adres || !WZOR_ADRESU.test(adres) || czyEmailPrzykladowy(adres)) return null
  return adres
}

/** Dane sklepu do e-maili. Błąd odczytu ustawień nie zatrzymuje wysyłki: zostają wartości zapasowe. */
export async function sklepDoPoczty(payload: Payload): Promise<SklepWPoczcie> {
  let u: Record<string, unknown> = {}
  try {
    const wynik = await payload.findGlobal({
      slug: 'ustawienia-sklepu',
      depth: 0,
      overrideAccess: true,
    })
    u = (wynik ?? {}) as unknown as Record<string, unknown>
  } catch (blad) {
    payload.logger.error({ err: blad, msg: 'E-mail: nie udało się odczytać Ustawień sklepu.' })
  }
  const zwroty = (u.zwroty && typeof u.zwroty === 'object' ? u.zwroty : {}) as Record<string, unknown>
  const dni = typeof zwroty.dniNaOdstapienie === 'number' ? zwroty.dniNaOdstapienie : 0
  return {
    nazwa: tekst(u.nazwa) ?? nazwaZapasowa(),
    odpowiedzDo: adresOdpowiedzi(u.email),
    telefon: tekst(u.telefon),
    sprzedawca: sprzedawcaZUstawien(u.sprzedawca),
    dniNaOdstapienie: Math.max(MIN_DNI_NA_ODSTAPIENIE, dni),
    kosztOdeslania: zwroty.kosztOdeslania === 'sprzedawca' ? 'sprzedawca' : 'klient',
    adresZwrotow: tekst(zwroty.adres),
    czasRealizacji: czasZUstawien(u.czasRealizacji),
  }
}

/** Nazwa nadawcy w cudzysłowie, bez znaków, które rozbiłyby nagłówek „From”. */
const nazwaWNaglowku = (nazwa: string): string =>
  `"${nazwa.replace(/["\\\r\n]/g, '').slice(0, 80)}"`

/**
 * Nagłówki wiadomości od sklepu: nadawca z nazwą sklepu i — gdy jest własny e-mail kontaktowy —
 * Reply-To, żeby odpowiedź klienta trafiła do sprzedawcy, a nie na adres wysyłkowy serwera.
 */
export function naglowkiSklepu(sklep: Pick<SklepWPoczcie, 'nazwa' | 'odpowiedzDo'>): {
  from: string
  replyTo?: string
} {
  return {
    from: `${nazwaWNaglowku(sklep.nazwa)} <${adresNadawcy()}>`,
    ...(sklep.odpowiedzDo ? { replyTo: sklep.odpowiedzDo } : {}),
  }
}
