/**
 * Zamknięcie otwartych płatności zamówienia u dostawcy (np. wygaszenie sesji Stripe Checkout).
 *
 * Wołane, zanim sklep zamknie transakcje zamówienia: przy anulowaniu (panel, zapis z panelu,
 * porządki) i przy ręcznym „Oznacz jako opłacone”. Bez tego klient z otwartą kartą płatności mógłby
 * zapłacić za zamówienie, którego już nie ma albo które jest opłacone.
 *
 * Nigdy nie rzuca: błąd (sieć, klucz) trafia do logu jako błąd. Gdy klient mimo to zapłaci, webhook
 * odnotuje wpłatę po anulowaniu albo drugą wpłatę i ostrzeże sprzedawcę — pieniądze nie giną po cichu.
 */
import type { Payload } from 'payload'

import type { IdDokumentu } from '@/lib/zamowienie/typy'
import { znajdzDostawce } from './rejestr'

const OTWARTE = ['pending', 'processing'] as const

export async function zamknijOtwartePlatnosci(
  payload: Payload,
  zamowienieId: IdDokumentu,
): Promise<number> {
  let zamkniete = 0
  try {
    const { docs } = await payload.find({
      collection: 'transactions',
      where: {
        and: [
          { order: { equals: zamowienieId } },
          { status: { in: [...OTWARTE] } },
          { idPlatnosci: { exists: true } },
        ],
      },
      pagination: false,
      depth: 0,
      overrideAccess: true,
      select: { dostawca: true, idPlatnosci: true },
    })
    for (const transakcja of docs) {
      const dostawca = znajdzDostawce(transakcja.dostawca ?? '')
      const idPlatnosci = transakcja.idPlatnosci
      if (!dostawca?.zamknijPlatnosc || !idPlatnosci) continue
      try {
        const wynik = await dostawca.zamknijPlatnosc(idPlatnosci)
        if (wynik === 'zamknieta') zamkniete++
        payload.logger.info({
          msg: `Zamówienie ${String(zamowienieId)}: płatność ${idPlatnosci} u ${dostawca.id} — ${wynik === 'zamknieta' ? 'zamknięta' : 'była już zamknięta'}.`,
        })
      } catch (blad) {
        payload.logger.error({
          err: blad,
          msg: `Zamówienie ${String(zamowienieId)}: nie udało się zamknąć płatności ${idPlatnosci} u ${dostawca.id}. Klient może jeszcze zapłacić — wpłatę webhook oznaczy do sprawdzenia.`,
        })
      }
    }
  } catch (blad) {
    payload.logger.error({
      err: blad,
      msg: `Zamówienie ${String(zamowienieId)}: nie udało się odczytać otwartych płatności do zamknięcia.`,
    })
  }
  return zamkniete
}
