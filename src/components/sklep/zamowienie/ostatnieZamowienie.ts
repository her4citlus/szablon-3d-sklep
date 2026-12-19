import { bezpiecznyAdresPotwierdzenia } from '@/lib/sklep/zamowienie'

/**
 * Adres strony ostatniego zamówienia złożonego w tej karcie przeglądarki.
 *
 * Po złożeniu zamówienia (płatność online albo przelew) klient, który wróci przyciskiem „wstecz”,
 * widzi koszyk jako pusty, bo jest już zamówiony — ten zapis pozwala wtedy wskazać stronę
 * zamówienia. Pamięć karty (`sessionStorage`) znika z zamknięciem karty. Zapis kasujemy,
 * gdy przestaje być potrzebny (zamówienie opłacone albo anulowane) i przy wylogowaniu,
 * żeby następna osoba przy tej samej karcie nie dostała odnośnika do cudzego zamówienia.
 */
const KLUCZ = 'ostatnie-zamowienie'

export function zapamietajOstatnieZamowienie(adres: string): void {
  if (!bezpiecznyAdresPotwierdzenia(adres)) return
  try {
    sessionStorage.setItem(KLUCZ, adres)
  } catch {
    // Zablokowana pamięć przeglądarki: brak skrótu do zamówienia, link jest też w e-mailu.
  }
}

export function adresOstatniegoZamowienia(): string | null {
  try {
    return bezpiecznyAdresPotwierdzenia(sessionStorage.getItem(KLUCZ))
  } catch {
    return null
  }
}

export function zapomnijOstatnieZamowienie(): void {
  try {
    sessionStorage.removeItem(KLUCZ)
  } catch {
    // Zablokowana pamięć przeglądarki: nie było czego zapisać, więc nie ma czego kasować.
  }
}
