/**
 * Teksty dokumentów sklepu liczone z ustawień: wzór formularza odstąpienia od umowy (załącznik
 * nr 2 do ustawy o prawach konsumenta) i zdania regulaminu o opiniach. Puste pola ustawień nie
 * zostawiają pustych miejsc ani „undefined”: linia znika albo brzmi ogólnie.
 * Czyste funkcje bez importów serwerowych. Wzory, nie porada prawna.
 */
import { adresPoczty, adresSprzedawcy } from './sprzedawca'
import type { Ustawienia } from './typy'

/**
 * Linie „Adresat” wzoru formularza: nazwa sprzedawcy, pełny adres pocztowy i e-mail — tyle,
 * ile sprzedawca podał. Bez nazwy sprzedawcy: nazwa sklepu i odesłanie do strony Kontakt.
 */
export function adresatFormularza(
  ustawienia: Pick<Ustawienia, 'nazwa' | 'sprzedawca' | 'email' | 'zwroty'>,
): string[] {
  const { sprzedawca, nazwa, zwroty } = ustawienia
  const email = adresPoczty(ustawienia.email) ? ustawienia.email?.trim() : null
  const adres = sprzedawca ? adresSprzedawcy(sprzedawca) : null
  const linie = [
    sprzedawca ? sprzedawca.nazwa : `Sprzedawca prowadzący sklep ${nazwa}`,
    adres ?? zwroty.adres,
    email ? `e-mail: ${email}` : null,
  ].filter((linia): linia is string => Boolean(linia))
  return adres || zwroty.adres || email
    ? linie
    : [...linie, 'adres i e-mail Sprzedawcy są na stronie Kontakt']
}

/** Pola wzoru formularza do wypełnienia przez konsumenta (brzmienie z załącznika nr 2). */
export const POLA_FORMULARZA_ODSTAPIENIA = [
  'Ja/My(*) niniejszym informuję/informujemy(*) o moim/naszym odstąpieniu od umowy sprzedaży następujących rzeczy(*) umowy dostawy następujących rzeczy(*) umowy o dzieło polegającej na wykonaniu następujących rzeczy(*)/o świadczenie następującej usługi(*)',
  'Data zawarcia umowy(*)/odbioru(*)',
  'Imię i nazwisko konsumenta(-ów)',
  'Adres konsumenta(-ów)',
  'Podpis konsumenta(-ów) (tylko jeżeli formularz jest przesyłany w wersji papierowej)',
  'Data',
] as const

/**
 * Zdanie o weryfikacji opinii (regulamin i strona produktu mówią to samo). Opisuje to, co robi kod
 * w `src/lib/opinie/zapisz.ts`: formularz jest tylko na stronie zamówienia (link z tokenem z e-maila;
 * zalogowany właściciel zamówienia też może go użyć), działa dopiero po wysłaniu zamówienia, jedna opinia na produkt w zamówieniu, a każda
 * nowa opinia czeka na zatwierdzenie przez sprzedawcę.
 */
export const ZDANIE_O_WERYFIKACJI_OPINII =
  'Opinię o produkcie może wystawić tylko osoba, która kupiła go w sklepie: formularz opinii jest na stronie zamówienia, do której prowadzi link z e-maili o zamówieniu, i działa dopiero po wysłaniu zamówienia. Do każdego produktu z zamówienia można dodać jedną opinię. Każdą opinię Sprzedawca czyta przed publikacją.'
