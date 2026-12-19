import type { ProductsValidation } from '@payloadcms/plugin-ecommerce/types'

/**
 * Walidacja pozycji przed płatnością. Zawsze wymagana jest cena. Stanu magazynowego nie sprawdza:
 * druk na zamówienie nie ma limitu sztuk, a pole `inventory` jest ukryte w panelu
 * (`bezLimituMagazynu`) — stara liczba w bazie nie może po cichu blokować sprzedaży.
 */
export const walidacjaProduktu: ProductsValidation = ({ currency, product, variant }) => {
  if (!currency) throw new Error('Brak waluty przy sprawdzaniu produktu.')
  const pole = `priceIn${currency.toUpperCase()}` as 'priceInPLN'

  const cel = variant ?? product
  if (!cel || typeof cel !== 'object') throw new Error('Nie znaleziono produktu.')

  const cena = cel[pole]
  if (typeof cena !== 'number' || cena <= 0) {
    throw new Error(`Produkt ${String(cel.id)} nie ma ceny w ${currency}.`)
  }
}
