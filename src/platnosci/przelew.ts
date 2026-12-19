/**
 * Przelew tradycyjny albo BLIK na telefon. Działa zawsze, bez kluczy.
 * Klient dostaje dane do przelewu (z grupy „Płatności” w ustawieniach sklepu), tytułem jest numer
 * zamówienia. Opłacenie oznacza wyłącznie administrator w panelu (zmiana statusu na „Opłacone”,
 * hook zapisuje kto i kiedy — `src/collections/Zamowienia/hooki.ts`). Ten dostawca nie ma webhooka.
 */
import type { Payload } from 'payload'

import type { InstrukcjaPrzelewu } from '@/lib/zamowienie/typy'
import type { DostawcaPlatnosci, ZamowienieDoZaplaty } from './typy'

export interface UstawieniaPlatnosci {
  odbiorca?: string | null
  numerRachunku?: string | null
  telefonBlik?: string | null
  dopisek?: string | null
}

const pusty = (w: string | null | undefined): string | null => (w && w.trim() ? w.trim() : null)

/**
 * Czy klient będzie wiedział, gdzie zapłacić: odbiorca z numerem rachunku albo telefon do BLIK.
 * Bez tego sklep nie oferuje przelewu (formularz i walidacja przy składaniu zamówienia).
 */
export function czyDanePrzelewuKompletne(
  platnosci: UstawieniaPlatnosci | null | undefined,
): boolean {
  if (!platnosci) return false
  const rachunek = Boolean(pusty(platnosci.odbiorca) && pusty(platnosci.numerRachunku))
  return rachunek || Boolean(pusty(platnosci.telefonBlik))
}

async function ustawieniaPlatnosci(payload: Payload): Promise<UstawieniaPlatnosci> {
  const ustawienia = await payload.findGlobal({
    slug: 'ustawienia-sklepu',
    depth: 0,
    overrideAccess: true,
  })
  return (ustawienia as { platnosci?: UstawieniaPlatnosci | null }).platnosci ?? {}
}

/** Numer rachunku w grupach po 4 znaki (bez zmiany treści). */
export function sformatujRachunek(numer: string | null): string | null {
  if (!numer) return null
  const zwarty = numer.replace(/\s+/g, '').toUpperCase()
  return zwarty.replace(/(.{4})(?=.)/g, '$1 ').trim()
}

export async function instrukcjaPrzelewu(
  payload: Payload,
  zamowienie: { numer: string; kwotaGrosze: number; waluta: string },
): Promise<InstrukcjaPrzelewu> {
  const platnosci = await ustawieniaPlatnosci(payload)
  return {
    odbiorca: pusty(platnosci.odbiorca),
    numerRachunku: sformatujRachunek(pusty(platnosci.numerRachunku)),
    tytul: zamowienie.numer,
    kwotaGrosze: zamowienie.kwotaGrosze,
    waluta: zamowienie.waluta,
    telefonBlik: pusty(platnosci.telefonBlik),
    dopisek: pusty(platnosci.dopisek),
  }
}

export const dostawcaPrzelew: DostawcaPlatnosci = {
  id: 'przelew',
  nazwa: 'Przelew lub BLIK na telefon',
  opis: 'Po złożeniu zamówienia pokażemy dane do przelewu. Realizację zaczynamy po zaksięgowaniu wpłaty.',
  czySkonfigurowany: () => true,
  // Bez danych do wpłaty klient nie wiedziałby, gdzie zapłacić — wtedy przelewu nie oferujemy.
  async czyGotowy({ payload }) {
    return czyDanePrzelewuKompletne(await ustawieniaPlatnosci(payload))
  },
  async rozpocznij(z: ZamowienieDoZaplaty, { payload }) {
    const tresc = await instrukcjaPrzelewu(payload, {
      numer: z.numer,
      kwotaGrosze: z.kwotaGrosze,
      waluta: z.waluta,
    })
    return { rodzaj: 'instrukcja', tresc }
  },
}
