import type { Order } from '@/payload-types'

type Pozycja = NonNullable<Order['items']>[number]

const idZ = (w: unknown): string | null => {
  if (typeof w === 'number' || typeof w === 'string') return String(w)
  if (w && typeof w === 'object' && 'id' in w) return String((w as { id: number | string }).id)
  return null
}

/**
 * Klucz wiersza kolejki druku. Pozycje bez napisu łączą się według produktu, koloru i rozmiaru;
 * pozycja z własnym napisem dostaje własny wiersz (zamówienie + pozycja), z napisem i numerem
 * zamówienia — każdy napis trzeba wydrukować osobno.
 */
export function kluczKolejki(
  zamowienie: Order,
  pozycja: Pozycja,
  numerPozycji: number,
): { klucz: string; napis: string | null; numerZamowienia: string | null } {
  const napis = pozycja.napis?.trim() || null
  if (napis) {
    return {
      klucz: ['napis', zamowienie.id, pozycja.id ?? numerPozycji].join('|'),
      napis,
      numerZamowienia: zamowienie.numer ?? null,
    }
  }
  const klucz = [
    idZ(pozycja.product) ?? pozycja.nazwa ?? 'Produkt',
    pozycja.kolor ?? '',
    pozycja.rozmiar ?? '',
  ].join('|')
  return { klucz, napis: null, numerZamowienia: null }
}
