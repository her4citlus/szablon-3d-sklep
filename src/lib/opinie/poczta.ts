/**
 * Odnośnik „Oceń zakup” w e-mailu o wysyłce (`wyslijPoWysylce` w `@/lib/zamowienie/poczta`).
 * E-maile są czystym tekstem; adres strony zamówienia z tokenem buduje `adresPotwierdzenia`
 * (identyfikator i token zakodowane `encodeURIComponent`).
 */

/** Kotwica sekcji opinii na stronie zamówienia (`OcenZakup`). */
export const KOTWICA_OCENY = 'ocen-zakup'

export function linieOceny(linkDoZamowienia: string): string[] {
  return [
    '',
    'Gdy paczka dotrze, napisz, jak się sprawdza — Twoja opinia pomoże innym klientom.',
    `Oceń zakup: ${linkDoZamowienia}#${KOTWICA_OCENY}`,
  ]
}
