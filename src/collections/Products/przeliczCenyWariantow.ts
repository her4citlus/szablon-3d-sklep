import type { CollectionAfterChangeHook } from 'payload'

import { przeliczWarianty } from '@/collections/Warianty/ceny'
import { odswiezPoZmianie } from '@/lib/sklep/odswiezanie'

/**
 * Po każdym zapisie produktu z wariantami przelicza te warianty, których cena nie zgadza się już
 * z ceną bazową + dopłatami (`src/collections/Warianty/ceny.ts`). Nie porównuje z poprzednim
 * stanem: przy publikacji szkicu poprzedni stan to już szkic z nową ceną, więc porównanie
 * przepuszczało zmianę ceny zrobioną w szkicu. Zapis szkicu opublikowanego produktu nic nie
 * zmienia (cena bazowa to cena opublikowana), więc autozapis kosztuje tylko odczyty.
 */
export const przeliczCenyWariantow: CollectionAfterChangeHook = async (args) => {
  const { doc, req } = args
  if (doc?.enableVariants && !req.context?.pominPrzeliczanieCen) {
    await przeliczWarianty(req, { product: { equals: doc.id } })
  }
  return odswiezPoZmianie(args)
}
