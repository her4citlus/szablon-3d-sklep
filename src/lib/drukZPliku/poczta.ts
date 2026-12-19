/**
 * E-maile zapytań o druk z pliku: powiadomienie sprzedawcy (wzór `wyslijDoSprzedawcy`), potwierdzenie
 * przyjęcia dla klienta i wycena z panelu. Wysyłka przez adapter poczty Payload. Błąd poczty trafia
 * do logu; tylko wycena zwraca wynik, bo sprzedawca musi wiedzieć, czy klient ją dostał.
 * W tematach nie ma danych od klienta — same stałe teksty i numer zapytania. Nazwa sklepu pochodzi
 * z Ustawień, a e-maile do klienta mają Reply-To z e-mailem kontaktowym sklepu (`@/lib/poczta/sklep`).
 */
import type { Payload } from 'payload'

import {
  adresOdpowiedzi,
  naglowkiSklepu,
  sklepDoPoczty,
  type SklepWPoczcie,
} from '@/lib/poczta/sklep'
import { adresPowiadomienSprzedawcy } from '@/lib/zamowienie/poczta'
import { formatujCene } from '@/lib/sklep/waluta'
import type { ZapytaniaODruk } from '@/payload-types'
import { getServerSideURL } from '@/utilities/getURL'
import { rozmiarPliku } from './stale'

type Zapytanie = Pick<
  ZapytaniaODruk,
  'id' | 'imie' | 'email' | 'kolor' | 'ilosc' | 'uwagi' | 'plik' | 'cenaGrosze' | 'odpowiedz'
>

async function wyslij(
  payload: Payload,
  sklep: Pick<SklepWPoczcie, 'nazwa' | 'odpowiedzDo'>,
  do_: string,
  temat: string,
  linie: string[],
): Promise<boolean> {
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
    return false
  }
}

const opisZapytania = (z: Zapytanie): string[] => [
  `Plik: ${z.plik?.nazwa ?? '—'}${z.plik?.rozmiar ? ` (${rozmiarPliku(z.plik.rozmiar)})` : ''}`,
  `Materiał i kolor: ${z.kolor}`,
  `Liczba sztuk: ${z.ilosc}`,
  ...(z.uwagi ? ['Uwagi:', z.uwagi] : []),
]

/**
 * Informacja przed zamówieniem wydruku z pliku: brak prawa odstąpienia (art. 38 ust. 1 pkt 3
 * ustawy o prawach konsumenta) i obowiązek zapłaty. Wzór — brzmienie do sprawdzenia przez prawnika.
 */
export const ZDANIA_PRZED_ZAMOWIENIEM_Z_PLIKU = [
  'Wydruk z Twojego pliku robimy według Twojego projektu. Dlatego po zamówieniu nie możesz od tej umowy odstąpić bez podania przyczyny (art. 38 ust. 1 pkt 3 ustawy o prawach konsumenta). Wady wydruku możesz reklamować tak jak przy każdym zakupie.',
  'Odpowiedź „zamawiam” na tę wiadomość to zamówienie z obowiązkiem zapłaty.',
] as const

/** Powiadomienie sprzedawcy na „E-mail kontaktowy” z Ustawień sklepu. Nie blokuje zapytania. */
export async function powiadomSprzedawce(payload: Payload, zapytanie: Zapytanie): Promise<void> {
  try {
    const adres = await adresPowiadomienSprzedawcy(payload, `Nowe zapytanie o druk ${zapytanie.id}`)
    if (!adres) return
    const { nazwa } = await sklepDoPoczty(payload)
    // Do sprzedawcy: odpowiedź na tę wiadomość ma trafić do klienta, który pytał.
    const doKlienta = { nazwa, odpowiedzDo: adresOdpowiedzi(zapytanie.email) }
    await wyslij(payload, doKlienta, adres, `Nowe zapytanie o druk z pliku (nr ${zapytanie.id})`, [
      `Nowe zapytanie o druk z pliku w sklepie ${nazwa}.`,
      '',
      `Klient: ${zapytanie.imie}`,
      ...opisZapytania(zapytanie),
      '',
      'Plik pobierzesz w panelu (tylko po zalogowaniu). Tam też wpiszesz cenę i wyślesz wycenę.',
      'Odpowiedź na tę wiadomość trafi do klienta.',
      `Zapytanie w panelu: ${getServerSideURL()}/admin/collections/zapytania-o-druk/${encodeURIComponent(String(zapytanie.id))}`,
    ])
  } catch (blad) {
    payload.logger.error({
      err: blad,
      msg: `Zapytanie o druk ${zapytanie.id}: nie udało się przygotować e-maila do sprzedawcy.`,
    })
  }
}

/** Potwierdzenie dla klienta, że zapytanie dotarło. */
export async function potwierdzKlientowi(payload: Payload, zapytanie: Zapytanie): Promise<void> {
  const sklep = await sklepDoPoczty(payload)
  await wyslij(payload, sklep, zapytanie.email, `Mamy Twoje zapytanie o druk — ${sklep.nazwa}`, [
    `Dzień dobry ${zapytanie.imie},`,
    '',
    'dostaliśmy Twój plik i zapytanie o druk. Sprawdzimy model i odpiszemy z ceną i terminem.',
    '',
    // Bez uwag z formularza: potwierdzenie idzie na adres wpisany przez gościa, więc nie może
    // nieść dowolnego tekstu od nadawcy (wiadomość „od sklepu” do obcej osoby).
    ...opisZapytania({ ...zapytanie, uwagi: null }),
    '',
    'Jeśli to nie Ty wysłałeś to zapytanie, zignoruj tę wiadomość — dane i plik usuniemy.',
    '',
    sklep.nazwa,
  ])
}

/** Wycena dla klienta: cena za całość i odpowiedź sprzedawcy. `true`, gdy poczta przyjęła wiadomość. */
export async function wyslijWycene(payload: Payload, zapytanie: Zapytanie): Promise<boolean> {
  const sklep = await sklepDoPoczty(payload)
  const adresStrony = getServerSideURL()
  return wyslij(payload, sklep, zapytanie.email, `Wycena druku z Twojego pliku — ${sklep.nazwa}`, [
    `Dzień dobry ${zapytanie.imie},`,
    '',
    `cena za całość: ${formatujCene(zapytanie.cenaGrosze ?? 0)}.`,
    '',
    ...(zapytanie.odpowiedz ? [zapytanie.odpowiedz, ''] : []),
    ...opisZapytania(zapytanie),
    '',
    ...ZDANIA_PRZED_ZAMOWIENIEM_Z_PLIKU,
    '',
    'Jeśli cena Ci odpowiada, odpisz na tę wiadomość, że zamawiasz — prześlemy dane do płatności.',
    `Zasady zakupów: ${adresStrony}/regulamin, zwroty i reklamacje: ${adresStrony}/zwroty`,
    '',
    sklep.nazwa,
  ])
}
