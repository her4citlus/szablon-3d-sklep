/**
 * Wystawienie opinii przez kupującego — rdzeń endpointu `POST /api/zamowienie/:id/opinia`
 * (`./endpoint.ts`), przyjmujący `payload` jawnie, żeby dało się go testować bez serwera Next.
 *
 * Kolejność sprawdzeń: zamówienie i dostęp (404 bez rozróżniania „nie ma” i „nie Twoje”), stan
 * „wysłane” (409), produkt w zamówieniu (404), dane formularza (400), druga opinia (409).
 * Identyfikator produktu do zapisu bierzemy z zamówienia, nie z formularza.
 */
import type { Payload } from 'payload'

import { rowneBezpiecznie } from '@/platnosci/podpis'
import type { Order, User } from '@/payload-types'
import type { IdDokumentu } from '@/lib/zamowienie/typy'
import { STAN_POCZATKOWY_OPINII } from './stany'
import type { WynikOpinii } from './typy'
import { sprawdzOpinie } from './walidacja'

export interface OdpowiedzOpinii {
  status: number
  tresc: WynikOpinii
}

const WZOR_ID_LICZBOWEGO = /^\d{1,15}$/
const WZOR_ID = /^[A-Za-z0-9_-]{1,64}$/

export const KOMUNIKATY_OPINII = {
  brakZamowienia: 'Nie ma takiego zamówienia albo link wygasł. Otwórz stronę zamówienia z e-maila.',
  przedWysylka: 'Opinię można wystawić, gdy zamówienie zostanie wysłane.',
  brakProduktu: 'Tego produktu nie ma w zamówieniu.',
  bledy: 'Popraw zaznaczone pola.',
  juzJest: 'Opinia o tym produkcie z tego zamówienia jest już zapisana. Dziękujemy!',
} as const

const blad = (status: number, komunikat: string): OdpowiedzOpinii => ({
  status,
  tresc: { rodzaj: 'blad', komunikat, status },
})

export const idZ = (w: unknown): IdDokumentu | null => {
  if (typeof w === 'number' || typeof w === 'string') return w
  if (w && typeof w === 'object' && 'id' in w) return (w as { id: IdDokumentu }).id
  return null
}

/**
 * Czy wołający jest kupującym: poprawny token z adresu strony zamówienia albo zalogowany
 * właściciel. Administrator nie jest kupującym — opinii za klienta nie wystawia.
 */
export function czyKupujacy(zamowienie: Order, token: unknown, uzytkownik: User | null): boolean {
  const wlasciciel = idZ(zamowienie.customer)
  if (uzytkownik && wlasciciel != null && String(wlasciciel) === String(uzytkownik.id)) return true
  return Boolean(
    typeof token === 'string' &&
    token &&
    zamowienie.accessToken &&
    rowneBezpiecznie(token, zamowienie.accessToken),
  )
}

/** Zamówienie po identyfikatorze z adresu (zły zapis identyfikatora = brak zamówienia). */
export async function zamowienieDoOpinii(payload: Payload, id: string): Promise<Order | null> {
  const wzor = payload.db.defaultIDType === 'number' ? WZOR_ID_LICZBOWEGO : WZOR_ID
  if (!wzor.test(id)) return null
  return payload.findByID({
    collection: 'orders',
    id,
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
  })
}

async function czyJestOpinia(
  payload: Payload,
  zamowienieId: IdDokumentu,
  produktId: IdDokumentu,
): Promise<boolean> {
  const { totalDocs } = await payload.count({
    collection: 'opinie',
    where: { and: [{ zamowienie: { equals: zamowienieId } }, { produkt: { equals: produktId } }] },
    overrideAccess: true,
  })
  return totalDocs > 0
}

export async function wystawOpinie(
  payload: Payload,
  argumenty: { zamowienieId: string; token: unknown; uzytkownik: User | null; dane: unknown },
): Promise<OdpowiedzOpinii> {
  const zamowienie = await zamowienieDoOpinii(payload, argumenty.zamowienieId)
  if (!zamowienie || !czyKupujacy(zamowienie, argumenty.token, argumenty.uzytkownik)) {
    return blad(404, KOMUNIKATY_OPINII.brakZamowienia)
  }
  if (zamowienie.status !== 'wyslane') return blad(409, KOMUNIKATY_OPINII.przedWysylka)

  const dane = argumenty.dane as { produkt?: unknown } | null
  const szukany = dane && typeof dane === 'object' ? dane.produkt : null
  const produktId =
    typeof szukany === 'number' || typeof szukany === 'string'
      ? (zamowienie.items ?? [])
          .map((p) => idZ(p.product))
          .find((id) => id != null && String(id) === String(szukany))
      : undefined
  if (produktId == null) return blad(404, KOMUNIKATY_OPINII.brakProduktu)

  const sprawdzenie = sprawdzOpinie(argumenty.dane)
  if (!sprawdzenie.ok) {
    return {
      status: 400,
      tresc: { rodzaj: 'bledy', komunikat: KOMUNIKATY_OPINII.bledy, bledy: sprawdzenie.bledy },
    }
  }

  if (await czyJestOpinia(payload, zamowienie.id, produktId)) {
    return blad(409, KOMUNIKATY_OPINII.juzJest)
  }
  try {
    const opinia = await payload.create({
      collection: 'opinie',
      data: {
        ...sprawdzenie.dane,
        // Ten sam typ identyfikatora co w pozycji zamówienia (SQLite: liczba).
        produkt: produktId as number,
        zamowienie: zamowienie.id,
        stan: STAN_POCZATKOWY_OPINII,
      },
      overrideAccess: true,
      depth: 0,
    })
    return {
      status: 201,
      tresc: {
        rodzaj: 'zapisano',
        opinia: { id: opinia.id, ocena: opinia.ocena, stan: opinia.stan },
      },
    }
  } catch (e) {
    // Dwa równoległe żądania: drugie odbija się od indeksu unikalnego (zamówienie + produkt).
    if (await czyJestOpinia(payload, zamowienie.id, produktId)) {
      return blad(409, KOMUNIKATY_OPINII.juzJest)
    }
    throw e
  }
}
