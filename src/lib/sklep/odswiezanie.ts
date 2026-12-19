import { revalidateTag } from 'next/cache'
import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  GlobalAfterChangeHook,
  PayloadRequest,
} from 'payload'

/**
 * Jeden znacznik cache dla wszystkich danych katalogu (produkty, kategorie, dostawy, pytania,
 * ustawienia). Funkcje z `src/lib/sklep/` cache'ują wyniki pod tym znacznikiem, a hooki
 * kolekcji unieważniają go po każdej zmianie w panelu.
 */
export const ZNACZNIK_SKLEPU = 'sklep'

function uniewaznij(req: PayloadRequest): void {
  if (req.context?.disableRevalidate) return
  try {
    revalidateTag(ZNACZNIK_SKLEPU, { expire: 0 })
  } catch (blad) {
    // Poza serwerem Next (np. skrypt `pnpm seed`) revalidateTag rzuca wyjątek — cache i tak nie istnieje.
    req.payload.logger.debug({
      err: blad,
      msg: 'Pominięto odświeżenie cache sklepu (poza Next.js).',
    })
  }
}

export const odswiezPoZmianie: CollectionAfterChangeHook = ({ doc, req }) => {
  uniewaznij(req)
  return doc
}

export const odswiezPoUsunieciu: CollectionAfterDeleteHook = ({ doc, req }) => {
  uniewaznij(req)
  return doc
}

export const odswiezGlobalPoZmianie: GlobalAfterChangeHook = ({ doc, req }) => {
  uniewaznij(req)
  return doc
}

/** Hooki do doklejenia w konfiguracji kolekcji katalogu. */
export const hookiOdswiezania = {
  afterChange: [odswiezPoZmianie],
  afterDelete: [odswiezPoUsunieciu],
}
