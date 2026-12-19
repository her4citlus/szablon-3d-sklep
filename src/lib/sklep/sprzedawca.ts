/**
 * Dane sprzedawcy i telefon sklepu w postaci do pokazania w stopce, na stronie kontaktu
 * i w regulaminie. Czyste funkcje bez importów serwerowych.
 */
import type { Sprzedawca } from './typy'

const MIN_CYFR_TELEFONU = 7

/** Adres sprzedawcy w jednej linii, np. „ul. Długa 1, 30-001 Kraków”; null, gdy nie podano nic. */
export function adresSprzedawcy(sprzedawca: Sprzedawca): string | null {
  const miejscowosc = [sprzedawca.kodPocztowy, sprzedawca.miasto].filter(Boolean).join(' ')
  const linia = [sprzedawca.ulica, miejscowosc].filter(Boolean).join(', ')
  return linia || null
}

/** Pełne dane sprzedawcy w jednej linii: nazwa, adres, NIP — tyle, ile sprzedawca podał. */
export function daneSprzedawcy(sprzedawca: Sprzedawca): string {
  const nip = sprzedawca.nip ? `NIP ${sprzedawca.nip}` : null
  return [sprzedawca.nazwa, adresSprzedawcy(sprzedawca), nip].filter(Boolean).join(', ')
}

/**
 * Adres `tel:` dla numeru wpisanego przez sprzedawcę (ze spacjami, myślnikami, nawiasami).
 * Zostają cyfry i wiodący plus; wpis bez sensownej liczby cyfr nie staje się odnośnikiem.
 */
export function adresTelefonu(telefon: string): string | null {
  const wpis = telefon.trim()
  const cyfry = wpis.replace(/\D/g, '')
  if (cyfry.length < MIN_CYFR_TELEFONU) return null
  return `tel:${wpis.startsWith('+') ? '+' : ''}${cyfry}`
}

// Bez `?`, `&` i `#`: wpis z panelu nie może dopisać do odnośnika pól `bcc`, `body` ani tematu.
const WZOR_EMAILA = /^[^\s@<>"?&#]+@[^\s@<>"?&#]+\.[^\s@<>"?&#]+$/

/** Adres `mailto:` dla e-maila z ustawień; wpis, który nie jest samym adresem, nie staje się odnośnikiem. */
export function adresPoczty(email: string | null | undefined): string | null {
  const wpis = email?.trim() ?? ''
  return WZOR_EMAILA.test(wpis) ? `mailto:${wpis}` : null
}
