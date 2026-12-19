/**
 * Powiadomienia sprzedawcy na kanale Discord (webhook z Ustawień sklepu → Powiadomienia):
 * po złożeniu zamówienia i po zaksięgowaniu wpłaty. Wzór: `wyslijDoSprzedawcy` z `./poczta.ts`.
 *
 * Adres webhooka to sekret (kto go zna, pisze na kanale sprzedawcy): czytamy go z pominięciem
 * kontroli dostępu tylko tutaj, sprawdzamy przed każdą wysyłką (`adresWebhookaDiscord`) i nigdy
 * nie wpisujemy do logu. Żądanie bez przekierowań i z limitem czasu; wiadomość bez wzmianek.
 * Każdy błąd trafia do logu i nigdy nie blokuje zamówienia ani webhooka płatności.
 */
import type { Payload } from 'payload'

import { nazwaZapasowa } from '@/lib/poczta/sklep'
import { adresWebhookaDiscord } from '@/lib/powiadomienia/adresDiscord'
import { formatujCene } from '@/lib/sklep/waluta'
import { ETYKIETY_DOSTAWCY } from '@/panel/etykiety'
import type { Order } from '@/payload-types'
import { getServerSideURL } from '@/utilities/getURL'

export const LIMIT_CZASU_DISCORD_MS = 5000
/** Discord przyjmuje najwyżej 2000 znaków treści; zostawiamy zapas na dopisek o skróceniu. */
const MAKS_ZNAKOW = 1900
const MAKS_POZYCJI = 15

/**
 * Bez wzmianek także w samym tekście: „@” z nazwy produktu albo imienia klienta dostaje znak
 * zerowej szerokości, więc „@everyone” nie wygląda na wzmiankę (i tak blokuje ją `allowed_mentions`).
 */
export const bezWzmianek = (tekst: string): string => tekst.replace(/@/g, '@​')

export type PowodDiscord = 'nadano' | 'brak-adresu' | 'zly-adres' | 'blad'

export interface WynikDiscord {
  ok: boolean
  powod: PowodDiscord
  /** Kod HTTP odpowiedzi Discorda, gdy ją dostaliśmy. */
  kod?: number
}

function liniePozycji(zamowienie: Order): string[] {
  const pozycje = zamowienie.items ?? []
  const linie = pozycje.slice(0, MAKS_POZYCJI).map((p) => {
    const cechy = [p.kolor, p.rozmiar].filter(Boolean).join(', ')
    const opis = cechy ? `${p.nazwa ?? 'Produkt'} (${cechy})` : (p.nazwa ?? 'Produkt')
    return `• ${opis} × ${p.quantity}`
  })
  const reszta = pozycje.length - MAKS_POZYCJI
  return reszta > 0 ? [...linie, `• …i ${reszta} więcej (pełna lista w panelu)`] : linie
}

function sposobPlatnosci(zamowienie: Order): string {
  const dostawca = zamowienie.platnosc?.dostawca
  return dostawca ? ETYKIETY_DOSTAWCY[dostawca] : '—'
}

/** Z danych klienta tylko imię i miejscowość — resztę sprzedawca zobaczy w panelu. */
function klient(zamowienie: Order): string | null {
  const tekst = [zamowienie.shippingAddress?.firstName, zamowienie.shippingAddress?.city]
    .map((t) => t?.trim())
    .filter(Boolean)
    .join(', ')
  return tekst || null
}

const adresWPanelu = (zamowienie: Order): string =>
  `${getServerSideURL()}/admin/collections/orders/${encodeURIComponent(String(zamowienie.id))}`

function skroc(linie: string[]): string {
  const tekst = bezWzmianek(linie.join('\n'))
  return tekst.length > MAKS_ZNAKOW ? `${tekst.slice(0, MAKS_ZNAKOW)}…` : tekst
}

/** Treść wiadomości o nowym zamówieniu (czysta funkcja, testowana bez sieci). */
export function wiadomoscONowymZamowieniu(zamowienie: Order, czyPrzelew: boolean): string {
  const kto = klient(zamowienie)
  return skroc([
    `**Nowe zamówienie ${zamowienie.numer}** — ${formatujCene(zamowienie.amount ?? 0)}`,
    `Płatność: ${sposobPlatnosci(zamowienie)} (${czyPrzelew ? 'czeka na wpłatę na Twoje konto' : 'czeka na płatność online'})`,
    `Dostawa: ${zamowienie.dostawa?.nazwa ?? '—'}`,
    ...(kto ? [`Klient: ${kto}`] : []),
    ...liniePozycji(zamowienie),
    `Zamówienie w panelu: ${adresWPanelu(zamowienie)}`,
  ])
}

/** Treść wiadomości o zaksięgowanej wpłacie. */
export function wiadomoscOWplacie(zamowienie: Order): string {
  const kto = klient(zamowienie)
  return skroc([
    `**Wpłata zaksięgowana: ${zamowienie.numer}** — ${formatujCene(zamowienie.amount ?? 0)}`,
    `Płatność: ${sposobPlatnosci(zamowienie)}`,
    `Dostawa: ${zamowienie.dostawa?.nazwa ?? '—'}`,
    ...(kto ? [`Klient: ${kto}`] : []),
    ...liniePozycji(zamowienie),
    'Zamówienie czeka na druk.',
    `Zamówienie w panelu: ${adresWPanelu(zamowienie)}`,
  ])
}

/** Opis błędu do logu — bez obiektu błędu, bo ten mógłby zawierać adres webhooka. */
function opisBledu(blad: unknown): string {
  const nazwa = blad instanceof Error ? blad.name : ''
  if (nazwa === 'TimeoutError' || nazwa === 'AbortError') {
    return `brak odpowiedzi w ${LIMIT_CZASU_DISCORD_MS / 1000} s`
  }
  return `błąd połączenia${nazwa ? ` (${nazwa})` : ''}`
}

/** Adres webhooka i nazwa sklepu (podpis wiadomości) z Ustawień; bez nazwy — `SITE_NAME`. */
async function zUstawien(
  payload: Payload,
): Promise<{ adres: string | null | undefined; nazwa: string }> {
  const ustawienia = await payload.findGlobal({
    slug: 'ustawienia-sklepu',
    depth: 0,
    overrideAccess: true,
  })
  return {
    adres: ustawienia.powiadomienia?.webhookDiscord,
    nazwa: ustawienia.nazwa?.trim() || nazwaZapasowa(),
  }
}

/**
 * Wysyła treść na webhook z Ustawień sklepu. Nigdy nie rzuca wyjątku. `opis` zaczyna komunikat
 * w logu (np. „Nowe zamówienie W-2026-0001”). Brak adresu to cisza — powiadomienia są opcjonalne.
 */
export async function wyslijNaDiscord(
  payload: Payload,
  tresc: string,
  opis: string,
): Promise<WynikDiscord> {
  try {
    const { adres: zapisany, nazwa } = await zUstawien(payload)
    if (!zapisany?.trim()) return { ok: false, powod: 'brak-adresu' }
    const adres = adresWebhookaDiscord(zapisany)
    if (!adres) {
      payload.logger.warn({
        msg: `${opis}: adres webhooka Discord w Ustawieniach sklepu jest nieprawidłowy — powiadomienia nie wysłano.`,
      })
      return { ok: false, powod: 'zly-adres' }
    }
    const odpowiedz = await fetch(adres, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: tresc,
        username: bezWzmianek(nazwa).slice(0, 80),
        allowed_mentions: { parse: [] },
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(LIMIT_CZASU_DISCORD_MS),
    })
    if (!odpowiedz.ok) {
      payload.logger.warn({
        msg: `${opis}: Discord odrzucił powiadomienie (kod ${odpowiedz.status}). Sprawdź adres webhooka w Ustawieniach sklepu.`,
      })
      return { ok: false, powod: 'blad', kod: odpowiedz.status }
    }
    return { ok: true, powod: 'nadano', kod: odpowiedz.status }
  } catch (blad) {
    payload.logger.warn({
      msg: `${opis}: nie udało się wysłać powiadomienia na Discord — ${opisBledu(blad)}.`,
    })
    return { ok: false, powod: 'blad' }
  }
}

/** Po złożeniu zamówienia (każdy sposób płatności). */
export async function powiadomDiscordONowymZamowieniu(
  payload: Payload,
  zamowienie: Order,
  czyPrzelew: boolean,
): Promise<void> {
  await wyslijNaDiscord(
    payload,
    wiadomoscONowymZamowieniu(zamowienie, czyPrzelew),
    `Nowe zamówienie ${zamowienie.numer}`,
  )
}

/** Po zaksięgowaniu wpłaty (webhook operatora albo oznaczenie przelewu w panelu). */
export async function powiadomDiscordOWplacie(payload: Payload, zamowienie: Order): Promise<void> {
  await wyslijNaDiscord(payload, wiadomoscOWplacie(zamowienie), `Wpłata ${zamowienie.numer}`)
}

/** Wiadomość próbna z przycisku w panelu. Nazwa sklepu stoi w podpisie nadawcy wiadomości. */
export function wyslijProbeNaDiscord(payload: Payload): Promise<WynikDiscord> {
  return wyslijNaDiscord(
    payload,
    'Wiadomość próbna ze sklepu. Jeśli ją widzisz, powiadomienia o zamówieniach będą przychodzić na ten kanał.',
    'Wiadomość próbna',
  )
}
