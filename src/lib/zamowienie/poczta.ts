/**
 * E-maile do klienta: po złożeniu, opłaceniu, wysłaniu i anulowaniu zamówienia, oraz do sprzedawcy
 * o nowym zamówieniu (`wyslijDoSprzedawcy`). Wysyłka przez adapter poczty Payload
 * (`src/lib/poczta/adapter.ts`). Błąd wysyłki jest logowany, zapisywany w historii zamówienia
 * („e-mail … nie wyszedł”) i nigdy nie blokuje zamówienia.
 *
 * Nazwa sklepu w tematach i podpisach pochodzi z Ustawień sklepu (`@/lib/poczta/sklep`), a e-maile
 * do klienta mają Reply-To z e-mailem kontaktowym sklepu — odpowiedź klienta trafia do sprzedawcy.
 * E-mail po złożeniu zamówienia to potwierdzenie zawarcia umowy (`./potwierdzenie.ts`).
 */
import type { Payload } from 'payload'

import {
  czyEmailPrzykladowy,
  naglowkiSklepu,
  sklepDoPoczty,
  type SklepWPoczcie,
} from '@/lib/poczta/sklep'
import { opisNapisu } from '@/lib/sklep/napis'
import { adresSledzenia } from '@/lib/sklep/sledzenie'
import { linieOceny } from '@/lib/opinie/poczta'
import { dopiszHistorie } from '@/collections/Zamowienia/historia'
import { liniaKoduWMailu } from '@/lib/kody/widok'
import { dniSlownie } from '@/lib/sklep/dokumenty'
import { dzisWWarszawie, opisDnia } from '@/lib/sklep/terminWysylki'
import { formatujCene } from '@/lib/sklep/waluta'
import { czyStatusZamowienia } from '@/lib/zamowienie/statusy'
import { ETYKIETY_DOSTAWCY } from '@/panel/etykiety'
import type { Order } from '@/payload-types'
import { getServerSideURL } from '@/utilities/getURL'
import { liniePotwierdzenia } from './potwierdzenie'
import { dniNaWplate, zdanieOTerminieWplaty } from './terminWplaty'

export { zdanieOTerminieWplaty } from './terminWplaty'
import type { InstrukcjaPrzelewu } from './typy'

// Sprawdzenie adresów przykładowych mieszka przy danych sklepu do poczty; ten eksport zostaje
// dla dotychczasowych odbiorców (lista kontrolna, testy).
export { czyEmailPrzykladowy } from '@/lib/poczta/sklep'

export function adresPotwierdzenia(zamowienie: Pick<Order, 'id' | 'accessToken'>): string {
  const token = zamowienie.accessToken ? `?token=${encodeURIComponent(zamowienie.accessToken)}` : ''
  return `/zamowienie/${encodeURIComponent(String(zamowienie.id))}${token}`
}

function liniePozycji(zamowienie: Order): string[] {
  return (zamowienie.items ?? []).map((p) => {
    // E-maile są czystym tekstem; napis nie ma końców wiersza (sprawdza go serwer), więc nie dopisze linii.
    const cechy = [p.kolor, p.rozmiar, opisNapisu(p.napis)].filter(Boolean).join(', ')
    const opis = cechy ? `${p.nazwa ?? 'Produkt'} (${cechy})` : (p.nazwa ?? 'Produkt')
    return `- ${opis} × ${p.quantity}: ${formatujCene(p.wartosc ?? 0)}`
  })
}

function podsumowanie(zamowienie: Order): string[] {
  const dostawa = zamowienie.dostawa
  return [
    'Zamówione produkty:',
    ...liniePozycji(zamowienie),
    '',
    `Produkty: ${formatujCene(zamowienie.kwotaPozycji ?? 0)}`,
    `Dostawa (${dostawa?.nazwa ?? '—'}): ${formatujCene(zamowienie.kwotaDostawy ?? 0)}`,
    ...liniaKoduWMailu(zamowienie),
    ...(dostawa?.kodPunktu ? [`Punkt odbioru: ${dostawa.kodPunktu}`] : []),
    `Razem: ${formatujCene(zamowienie.amount ?? 0)}`,
  ]
}

/** Termin z kolejki druku zapisany przy składaniu — ten sam, który klient widział w formularzu. */
export function linieTerminu(
  zamowienie: Pick<Order, 'przewidywanaWysylka' | 'createdAt'>,
  czyPrzelew: boolean,
): string[] {
  const dzien = zamowienie.przewidywanaWysylka
  if (!dzien || !/^\d{4}-\d{2}-\d{2}$/.test(dzien)) return []
  const kiedy = opisDnia(dzien, dzisWWarszawie(new Date(zamowienie.createdAt)))
  return [
    czyPrzelew
      ? `Przewidywana wysyłka: około ${kiedy}, jeśli wpłata dotrze dziś.`
      : `Przewidywana wysyłka: około ${kiedy}.`,
  ]
}

/** Termin wpłaty przelewem — ten sam, po którym porządki anulują zamówienie (`@/lib/porzadki`). */

function liniePrzelewu(instrukcja: InstrukcjaPrzelewu): string[] {
  // Zamówienie sprzed uzupełnienia danych w panelu: nie udajemy, że dane są w wiadomości.
  if (!instrukcja.numerRachunku && !instrukcja.telefonBlik) {
    return [
      `Kwota do zapłaty: ${formatujCene(instrukcja.kwotaGrosze)}, tytuł przelewu: ${instrukcja.tytul}.`,
      'Sklep nie podał jeszcze danych do wpłaty — odpisz na tę wiadomość, a prześlemy je.',
    ]
  }
  return [
    'Dane do przelewu:',
    ...(instrukcja.odbiorca ? [`Odbiorca: ${instrukcja.odbiorca}`] : []),
    ...(instrukcja.numerRachunku ? [`Numer rachunku: ${instrukcja.numerRachunku}`] : []),
    `Tytuł przelewu: ${instrukcja.tytul}`,
    `Kwota: ${formatujCene(instrukcja.kwotaGrosze)}`,
    ...(instrukcja.telefonBlik ? [`BLIK na telefon: ${instrukcja.telefonBlik}`] : []),
    ...(instrukcja.dopisek ? ['', instrukcja.dopisek] : []),
    '',
    zdanieOTerminieWplaty(),
  ]
}

/**
 * Nieudany e-mail zostawia wpis w historii zamówienia (stan bez zmian), żeby sprzedawca widział
 * w panelu, że klient go nie dostał. We wpisie tylko temat — bez adresu i treści.
 */
async function odnotujNieudanyEmail(
  payload: Payload,
  zamowienie: Pick<Order, 'id' | 'status'>,
  temat: string,
): Promise<void> {
  if (!czyStatusZamowienia(zamowienie.status)) return
  await dopiszHistorie(payload, zamowienie.id, {
    z: zamowienie.status,
    na: zamowienie.status,
    kto: `sklep: e-mail „${temat}” nie wyszedł`,
    zrodlo: 'system',
  })
}

/**
 * `true`, gdy wiadomość wyszła albo nie było adresata (nie ma czego ponawiać); `false` po błędzie
 * poczty. Błąd trafia do logu i — gdy podano zamówienie — do jego historii.
 */
async function wyslij(
  payload: Payload,
  sklep: Pick<SklepWPoczcie, 'nazwa' | 'odpowiedzDo'>,
  do_: string | null | undefined,
  temat: string,
  linie: string[],
  zamowienie?: Pick<Order, 'id' | 'status'>,
): Promise<boolean> {
  if (!do_) return true
  try {
    await payload.sendEmail({
      ...naglowkiSklepu(sklep),
      to: do_,
      subject: temat,
      text: linie.join('\n'),
    })
    return true
  } catch (blad) {
    payload.logger.error({ err: blad, msg: `Nie udało się wysłać e-maila „${temat}”.` })
    if (zamowienie) await odnotujNieudanyEmail(payload, zamowienie, temat)
    return false
  }
}

/**
 * Pilna wiadomość do sprzedawcy (np. odrzucany webhook płatności) na adres z Ustawień sklepu.
 * Treść podaje wołający: bez sekretów i bez danych klientów. `false`, gdy nie wyszła.
 */
export async function wyslijAlarmDoSprzedawcy(
  payload: Payload,
  temat: string,
  linie: string[],
): Promise<boolean> {
  try {
    const adres = await adresPowiadomienSprzedawcy(payload, temat)
    if (!adres) return false
    const { nazwa } = await sklepDoPoczty(payload)
    return await wyslij(payload, { nazwa, odpowiedzDo: null }, adres, temat, linie)
  } catch (blad) {
    payload.logger.error({ err: blad, msg: `${temat}: nie udało się przygotować e-maila.` })
    return false
  }
}

export async function wyslijPoZlozeniu(
  payload: Payload,
  zamowienie: Order,
  instrukcja: InstrukcjaPrzelewu | null,
): Promise<void> {
  const adresStrony = getServerSideURL()
  const sklep = await sklepDoPoczty(payload)
  await wyslij(
    payload,
    sklep,
    zamowienie.customerEmail,
    `Potwierdzenie zamówienia ${zamowienie.numer} — ${sklep.nazwa}`,
    liniePotwierdzenia({
      zamowienie,
      sklep,
      adresStrony,
      linkDoZamowienia: `${adresStrony}${adresPotwierdzenia(zamowienie)}`,
      podsumowanie: podsumowanie(zamowienie),
      stanPlatnosci: [
        instrukcja
          ? 'Zamówienie czeka na płatność. Realizację zaczniemy po zaksięgowaniu wpłaty.'
          : 'Zamówienie czeka na potwierdzenie płatności od operatora płatności. Napiszemy, gdy ją otrzymamy.',
        ...linieTerminu(zamowienie, instrukcja !== null),
      ],
      przelew: instrukcja ? liniePrzelewu(instrukcja) : [],
    }),
    zamowienie,
  )
}

/**
 * Adres „E-mail kontaktowy” z Ustawień sklepu do powiadomień sprzedawcy albo `null`. Brak adresu
 * to błąd w logu, adres przykładowy — ostrzeżenie (lista „Zanim wpuścisz klientów” też o nim mówi).
 * `opis` zaczyna komunikat w logu, np. „Nowe zamówienie W-2026-0001”.
 */
export async function adresPowiadomienSprzedawcy(
  payload: Payload,
  opis: string,
): Promise<string | null> {
  const ustawienia = await payload.findGlobal({
    slug: 'ustawienia-sklepu',
    depth: 0,
    overrideAccess: true,
  })
  const adres = ustawienia.email?.trim()
  if (!adres) {
    payload.logger.error({
      msg: `${opis}: w Ustawieniach sklepu brak pola „E-mail kontaktowy” — sprzedawca nie dostał powiadomienia.`,
    })
    return null
  }
  if (czyEmailPrzykladowy(adres)) {
    payload.logger.warn({
      msg: `${opis}: „E-mail kontaktowy” w Ustawieniach sklepu to adres przykładowy (${adres}) — powiadomienia nie wysłano. Wpisz swój adres.`,
    })
    return null
  }
  return adres
}

/**
 * Powiadomienie sprzedawcy o nowym zamówieniu, na adres „E-mail kontaktowy” z Ustawień sklepu.
 * Jedna wiadomość w chwili złożenia, dla każdego sposobu płatności (przy płatności online stan
 * zmieni się sam, gdy operator potwierdzi wpłatę — osobnego e-maila po opłaceniu nie ma).
 * Z danych klienta tylko imię i miasto: resztę sprzedawca zobaczy w panelu po zalogowaniu.
 * Brak adresu, adres przykładowy albo błąd poczty trafia do logu i nie blokuje zamówienia.
 */
export async function wyslijDoSprzedawcy(
  payload: Payload,
  zamowienie: Order,
  czyPrzelew: boolean,
): Promise<void> {
  try {
    const adres = await adresPowiadomienSprzedawcy(payload, `Nowe zamówienie ${zamowienie.numer}`)
    if (!adres) return
    const { nazwa } = await sklepDoPoczty(payload)
    const dostawca = zamowienie.platnosc?.dostawca
    const klient = [zamowienie.shippingAddress?.firstName, zamowienie.shippingAddress?.city]
      .map((t) => t?.trim())
      .filter(Boolean)
      .join(', ')
    await wyslij(
      payload,
      // Wiadomość do samego sprzedawcy: bez Reply-To na jego własny adres.
      { nazwa, odpowiedzDo: null },
      adres,
      `Nowe zamówienie ${zamowienie.numer}: ${formatujCene(zamowienie.amount ?? 0)}`,
      [
        `Nowe zamówienie ${zamowienie.numer} w sklepie ${nazwa}.`,
        '',
        `Kwota: ${formatujCene(zamowienie.amount ?? 0)}`,
        `Płatność: ${dostawca ? ETYKIETY_DOSTAWCY[dostawca] : '—'}`,
        czyPrzelew
          ? 'Stan: czeka na wpłatę na Twoje konto. Gdy zobaczysz przelew, oznacz zamówienie jako opłacone w panelu.'
          : 'Stan: czeka na płatność online. Operator płatności sam zmieni stan na „Opłacone”, gdy dostanie pieniądze.',
        ...(klient ? [`Klient: ${klient}`] : []),
        '',
        ...podsumowanie(zamowienie),
        '',
        `Zamówienie w panelu: ${getServerSideURL()}/admin/collections/orders/${encodeURIComponent(String(zamowienie.id))}`,
      ],
      zamowienie,
    )
  } catch (blad) {
    payload.logger.error({
      err: blad,
      msg: `Nowe zamówienie ${zamowienie.numer}: nie udało się przygotować e-maila do sprzedawcy.`,
    })
  }
}

/** `false`, gdy e-mail nie wyszedł (wtedy jest też wpis w historii zamówienia). */
export async function wyslijPoOplaceniu(payload: Payload, zamowienie: Order): Promise<boolean> {
  const link = `${getServerSideURL()}${adresPotwierdzenia(zamowienie)}`
  const sklep = await sklepDoPoczty(payload)
  return wyslij(
    payload,
    sklep,
    zamowienie.customerEmail,
    `Płatność za zamówienie ${zamowienie.numer} przyjęta — ${sklep.nazwa}`,
    [
      'Dzień dobry,',
      '',
      `otrzymaliśmy płatność za zamówienie ${zamowienie.numer} (${formatujCene(zamowienie.amount ?? 0)}).`,
      'Zaczynamy druk. Napiszemy ponownie, gdy paczka zostanie wysłana.',
      '',
      `Stan zamówienia: ${link}`,
      '',
      sklep.nazwa,
    ],
    zamowienie,
  )
}

export async function wyslijPoWysylce(payload: Payload, zamowienie: Order): Promise<void> {
  const link = `${getServerSideURL()}${adresPotwierdzenia(zamowienie)}`
  const przesylka = zamowienie.przesylka
  const dostawa = zamowienie.dostawa
  const sledzenie = adresSledzenia({
    przewoznik: przesylka?.przewoznik,
    numer: przesylka?.numer,
    nazwaDostawy: dostawa?.nazwa,
  })
  const sklep = await sklepDoPoczty(payload)
  await wyslij(
    payload,
    sklep,
    zamowienie.customerEmail,
    `Zamówienie ${zamowienie.numer} zostało wysłane — ${sklep.nazwa}`,
    [
      'Dzień dobry,',
      '',
      `zamówienie ${zamowienie.numer} zostało wysłane.`,
      ...(dostawa?.nazwa ? [`Sposób dostawy: ${dostawa.nazwa}`] : []),
      ...(dostawa?.kodPunktu ? [`Punkt odbioru: ${dostawa.kodPunktu}`] : []),
      ...(przesylka?.przewoznik ? [`Przewoźnik: ${przesylka.przewoznik}`] : []),
      ...(przesylka?.numer ? [`Numer przesyłki: ${przesylka.numer}`] : []),
      ...(sledzenie ? [`Śledź przesyłkę: ${sledzenie}`] : []),
      '',
      `Stan zamówienia: ${link}`,
      ...linieOceny(link),
      '',
      sklep.nazwa,
    ],
    zamowienie,
  )
}

/**
 * Przyczyna anulowania w e-mailu. Porządki zapisują znacznik `anulowanoAutomatycznieO`, gdy
 * przelew nie dotarł w terminie; anulowanie z panelu nie ma pola na przyczynę, więc zdanie jest ogólne.
 */
function przyczynaAnulowania(
  zamowienie: Pick<Order, 'anulowanoAutomatycznieO'>,
  byloOplacone: boolean,
): string {
  if (!byloOplacone && zamowienie.anulowanoAutomatycznieO) {
    return `Wpłata nie dotarła w ciągu ${dniSlownie(dniNaWplate())} od złożenia zamówienia, więc sklep anulował je automatycznie.`
  }
  return 'Anulował je sklep. Jeśli nie wiesz dlaczego albo chcesz złożyć zamówienie ponownie, odpisz na tę wiadomość.'
}

export async function wyslijPoAnulowaniu(
  payload: Payload,
  zamowienie: Order,
  byloOplacone: boolean,
): Promise<void> {
  const sklep = await sklepDoPoczty(payload)
  await wyslij(
    payload,
    sklep,
    zamowienie.customerEmail,
    `Zamówienie ${zamowienie.numer} zostało anulowane`,
    [
      'Dzień dobry,',
      '',
      `zamówienie ${zamowienie.numer} zostało anulowane.`,
      przyczynaAnulowania(zamowienie, byloOplacone),
      byloOplacone
        ? 'Odezwiemy się w sprawie zwrotu wpłaty. Pieniądze oddamy tą samą metodą płatności, chyba że ustalimy inaczej.'
        : 'Zamówienie nie było opłacone, więc nie musisz nic robić. Jeśli przelew został już wysłany, odpisz na tę wiadomość, a zwrócimy pieniądze.',
      '',
      sklep.nazwa,
    ],
    zamowienie,
  )
}
