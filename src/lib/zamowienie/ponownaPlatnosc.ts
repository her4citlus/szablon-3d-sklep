/**
 * „Zapłać teraz” na stronie zamówienia, które czeka na płatność online (np. klient przerwał płatność
 * i wrócił do sklepu). Rdzeń `POST /api/zamowienie/:id/platnosc` (`./endpoint.ts`).
 *
 * Zasada: jedno zamówienie = jedna sesja płatności u dostawcy. Serwer NIE zakłada nowej sesji, tylko
 * oddaje adres tej, którą otworzył przy składaniu zamówienia (zapisany w transakcji). Dzięki temu
 * klient nie może zapłacić dwa razy za to samo zamówienie dwiema sesjami, a kwota pochodzi wyłącznie
 * z zapisanej transakcji — żądanie niesie tylko token dostępu.
 * - Dostawca `testowy`: sesja (bramka) działa, dopóki transakcja czeka na wpłatę.
 * - Stripe Checkout: sesja zostaje otwarta po powrocie klienta przez `cancel_url`, aż wygaśnie
 *   (domyślnie 24 h). Wygaśnięcie przychodzi webhookiem `checkout.session.expired`, który anuluje
 *   zamówienie i zwalnia koszyk — wtedy „Zapłać teraz” już się nie pokazuje (docs/PLATNOSCI.md).
 * Gdy sesji nie da się użyć ponownie (brak zapisanego adresu, kwota transakcji niezgodna
 * z zamówieniem), klient dostaje prośbę o kontakt, a szczegóły trafiają do logu serwera.
 */
import type { Payload } from 'payload'

import { bezpiecznyAdresPlatnosci } from '@/lib/sklep/zamowienie'
import { znajdzDostawce } from '@/platnosci/rejestr'
import type { Order, Transaction, User } from '@/payload-types'
import { getServerSideURL } from '@/utilities/getURL'
import type { OdpowiedzZamowienia } from './skladanie'
import { skrot } from './skladanie'
import type { IdDokumentu } from './typy'
import { czyMaDostep } from './zapytania'

export const KOMUNIKAT_BRAK_ZAMOWIENIA = 'Nie znaleziono zamówienia.'
const KOMUNIKAT_NIE_CZEKA = 'To zamówienie nie czeka już na płatność. Odśwież stronę, żeby zobaczyć jego stan.'
const KOMUNIKAT_PRZELEW =
  'To zamówienie opłacasz przelewem — dane do wpłaty są na stronie zamówienia.'
const KOMUNIKAT_KONTAKT =
  'Nie możemy otworzyć płatności ponownie. Napisz do nas i podaj numer zamówienia — pomożemy ją dokończyć.'

const blad = (status: number, komunikat: string): OdpowiedzZamowienia => ({
  status,
  tresc: { rodzaj: 'blad', komunikat, status },
})

/** Id z adresu: liczba (SQLite) albo krótki identyfikator; reszta — jak brak zamówienia. */
function idZamowienia(surowe: string): IdDokumentu | null {
  if (/^\d{1,15}$/.test(surowe)) return Number(surowe)
  return /^[A-Za-z0-9_-]{1,64}$/.test(surowe) ? surowe : null
}

async function znajdzZamowienie(payload: Payload, id: IdDokumentu): Promise<Order | null> {
  try {
    return await payload.findByID({
      collection: 'orders',
      id,
      depth: 0,
      overrideAccess: true,
      disableErrors: true,
    })
  } catch {
    // Id w złym formacie dla bazy — dla klienta to samo co brak zamówienia.
    return null
  }
}

/** Najnowsza oczekująca transakcja tego dostawcy dla zamówienia. */
async function otwartaTransakcja(
  payload: Payload,
  zamowienie: Order,
  dostawca: string,
): Promise<Transaction | null> {
  const wynik = await payload.find({
    collection: 'transactions',
    where: {
      and: [
        { order: { equals: zamowienie.id } },
        { dostawca: { equals: dostawca } },
        { status: { equals: 'pending' } },
      ],
    },
    sort: '-createdAt',
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return wynik.docs[0] ?? null
}

export async function ponowPlatnosc(
  payload: Payload,
  argumenty: { id: string; token: unknown; uzytkownik: User | null },
): Promise<OdpowiedzZamowienia> {
  const id = idZamowienia(argumenty.id)
  const zamowienie = id == null ? null : await znajdzZamowienie(payload, id)
  // Token tylko jako tekst; tablica, liczba czy obiekt to brak tokenu.
  const token = typeof argumenty.token === 'string' ? argumenty.token : null
  if (!zamowienie || !czyMaDostep(zamowienie, token, argumenty.uzytkownik)) {
    return blad(404, KOMUNIKAT_BRAK_ZAMOWIENIA)
  }
  if (zamowienie.status !== 'oczekuje-na-platnosc') return blad(409, KOMUNIKAT_NIE_CZEKA)

  const idDostawcy = zamowienie.platnosc?.dostawca ?? null
  const dostawca = idDostawcy ? znajdzDostawce(idDostawcy) : null
  if (idDostawcy === 'przelew') return blad(409, KOMUNIKAT_PRZELEW)
  // Płatność online = dostawca z webhookiem (potwierdzenie przychodzi od niego, nie od klienta).
  if (!dostawca?.zweryfikujWebhook) {
    payload.logger.warn({
      msg: `Zapłać teraz: zamówienie ${zamowienie.numer} ma dostawcę ${idDostawcy ?? '-'}, który nie jest teraz dostępny.`,
    })
    return blad(409, KOMUNIKAT_KONTAKT)
  }

  const transakcja = await otwartaTransakcja(payload, zamowienie, dostawca.id)
  const kwotaZgodna =
    transakcja != null &&
    transakcja.amount === zamowienie.amount &&
    (transakcja.currency ?? '').toUpperCase() === (zamowienie.currency ?? '').toUpperCase()
  const adres = transakcja
    ? bezpiecznyAdresPlatnosci(transakcja.adresPlatnosci, getServerSideURL())
    : null
  if (!transakcja || !kwotaZgodna || !adres) {
    payload.logger.error({
      msg: `Zapłać teraz: zamówienie ${zamowienie.numer} nie ma otwartej sesji płatności do ponownego użycia (transakcja ${transakcja?.id ?? '-'}, kwota zgodna: ${kwotaZgodna}, adres: ${adres ? 'jest' : 'brak'}). Sprawdź płatność u dostawcy ${dostawca.id}.`,
    })
    return blad(409, KOMUNIKAT_KONTAKT)
  }

  return { status: 200, tresc: { rodzaj: 'przekierowanie', zamowienie: skrot(zamowienie), adres } }
}
