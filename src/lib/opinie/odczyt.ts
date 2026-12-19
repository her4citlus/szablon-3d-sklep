/**
 * Odczyt opinii dla witryny — rdzeń funkcji z `./index.ts`, przyjmujący `payload` jawnie.
 *
 * Opinie produktu czytamy z uprawnieniami gościa (`overrideAccess: false`): reguła odczytu kolekcji
 * sama zawęża wynik do opinii „widocznych” i ukrywa pole `zamowienie`, więc ten kod nie może
 * pokazać niezatwierdzonej opinii nawet przez pomyłkę.
 */
import type { Payload } from 'payload'

import type { Opinia, Order, User } from '@/payload-types'
import type { IdDokumentu } from '@/lib/zamowienie/typy'
import { czyStanOpinii } from './stany'
import type { OcenaZamowienia, OpiniaWidok, OpinieProduktu, PozycjaDoOceny } from './typy'
import { podpisZAdresu } from './walidacja'
import { czyKupujacy, idZ, zamowienieDoOpinii } from './zapisz'

/** Ile najnowszych opinii pokazuje strona produktu. */
export const ILE_OPINII_NA_STRONIE = 10

const PUBLICZNIE = { overrideAccess: false } as const

const widokOpinii = (o: Opinia): OpiniaWidok => ({
  id: o.id,
  ocena: o.ocena,
  tresc: o.tresc,
  podpis: o.podpis,
  data: o.createdAt,
  odpowiedz: o.odpowiedz?.trim() || null,
})

export async function zapytajOpinieProduktu(
  payload: Payload,
  produktId: IdDokumentu,
  ile = ILE_OPINII_NA_STRONIE,
): Promise<OpinieProduktu> {
  const gdzie = { produkt: { equals: produktId } }
  const [najnowsze, oceny] = await Promise.all([
    payload.find({
      collection: 'opinie',
      where: gdzie,
      sort: '-createdAt',
      limit: ile,
      depth: 0,
      ...PUBLICZNIE,
    }),
    payload.find({
      collection: 'opinie',
      where: gdzie,
      select: { ocena: true },
      pagination: false,
      depth: 0,
      ...PUBLICZNIE,
    }),
  ])
  const liczba = oceny.docs.length
  const suma = oceny.docs.reduce((razem, o) => razem + (o.ocena ?? 0), 0)
  return {
    liczba,
    srednia: liczba > 0 ? suma / liczba : 0,
    opinie: najnowsze.docs.map(widokOpinii),
  }
}

/** Produkty wysłanego zamówienia (bez powtórzeń wariantów) z opiniami już wystawionymi. */
export async function pozycjeDoOceny(
  payload: Payload,
  zamowienie: Order,
): Promise<PozycjaDoOceny[]> {
  const wystawione = await payload.find({
    collection: 'opinie',
    where: { zamowienie: { equals: zamowienie.id } },
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })
  const poProdukcie = new Map(wystawione.docs.map((o) => [String(idZ(o.produkt)), o]))
  const pozycje = new Map<string, PozycjaDoOceny>()
  for (const pozycja of zamowienie.items ?? []) {
    const produktId = idZ(pozycja.product)
    if (produktId == null || pozycje.has(String(produktId))) continue
    const opinia = poProdukcie.get(String(produktId))
    pozycje.set(String(produktId), {
      produktId,
      nazwa: pozycja.nazwa ?? 'Produkt',
      opinia:
        opinia && czyStanOpinii(opinia.stan) ? { ocena: opinia.ocena, stan: opinia.stan } : null,
    })
  }
  return [...pozycje.values()]
}

/**
 * Dane sekcji „Oceń zakup” albo `null`: brak zamówienia, brak dostępu kupującego (token albo
 * zalogowany właściciel) albo zamówienie jeszcze niewysłane.
 */
export async function zapytajOceneZamowienia(
  payload: Payload,
  id: string,
  opcje: { token?: unknown; uzytkownik?: User | null } = {},
): Promise<OcenaZamowienia | null> {
  const zamowienie = await zamowienieDoOpinii(payload, id)
  if (!zamowienie || !czyKupujacy(zamowienie, opcje.token, opcje.uzytkownik ?? null)) return null
  if (zamowienie.status !== 'wyslane') return null
  return {
    zamowienieId: zamowienie.id,
    podpisDomyslny: podpisZAdresu(
      zamowienie.shippingAddress?.firstName,
      zamowienie.shippingAddress?.lastName,
    ),
    pozycje: await pozycjeDoOceny(payload, zamowienie),
  }
}
