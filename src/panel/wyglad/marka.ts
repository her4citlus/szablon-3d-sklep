/**
 * Nazwa, logo i akcent sklepu dla panelu (nagłówek, ekran logowania, barwy). Czytane z globalu
 * „Ustawienia sklepu” raz na żądanie (`cache` z React). To dane publiczne — te same widzi klient
 * w witrynie — więc wolno je pokazać także na ekranie logowania.
 */
import type { Payload } from 'payload'
import { cache } from 'react'

import { ocenAkcent, tekstNaAkcencie } from '@/lib/sklep/kontrast'
import { AKCENTY, WZOR_HEX } from '@/lib/sklep/stale'

export interface MarkaSklepu {
  nazwa: string
  logo: { url: string; alt: string } | null
  /** Zawsze poprawny kolor #RRGGBB (zły zapis w bazie zastępuje pierwszy akcent z KIERUNEK.md). */
  akcent: string
  naAkcencie: string
}

const DOMYSLNA: MarkaSklepu = {
  nazwa: 'Sklep',
  logo: null,
  akcent: AKCENTY[0].hex,
  naAkcencie: tekstNaAkcencie(AKCENTY[0].hex).kolor,
}

export const pobierzMarke = cache(async (payload: Payload): Promise<MarkaSklepu> => {
  try {
    const u = await payload.findGlobal({
      slug: 'ustawienia-sklepu',
      depth: 1,
      overrideAccess: false,
    })
    // Ten sam zapas co w witrynie: kolor zapisany przed regułą tła (< 3:1) daje akcent domyślny.
    const poprawny = WZOR_HEX.test(u.akcent ?? '') && ocenAkcent(u.akcent).dopuszczalny
    const akcent = poprawny ? u.akcent.toUpperCase() : DOMYSLNA.akcent
    const logo = u.logo && typeof u.logo === 'object' && u.logo.url ? u.logo : null
    return {
      nazwa: u.nazwa?.trim() || DOMYSLNA.nazwa,
      logo: logo?.url ? { url: logo.url, alt: logo.alt || u.nazwa } : null,
      akcent,
      naAkcencie: tekstNaAkcencie(akcent).kolor,
    }
  } catch (blad) {
    payload.logger.warn({ err: blad, msg: 'Panel: nie udało się odczytać ustawień sklepu.' })
    return DOMYSLNA
  }
})
