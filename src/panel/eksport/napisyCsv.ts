import type { Order } from '@/payload-types'

/**
 * Kolumna „Napisy na wydrukach”: pozycje z własnym napisem, np. „1 × Brelok Heks: ALA | 2 × Brelok
 * Heks: OLA”. Komórkę zabezpiecza przed formułami `komorkaCsv` (jak każdą inną).
 */
export function napisyTekstem(zamowienie: Order): string {
  return (zamowienie.items ?? [])
    .filter((p) => p.napis)
    .map((p) => `${p.quantity} × ${p.nazwa ?? 'Produkt'}: ${p.napis}`)
    .join(' | ')
}
