/**
 * Konto klienta po stronie serwera: zalogowany klient i jego zamówienia.
 *
 * Szczegóły zamówienia (numer, stan, kwoty, pozycje z chwili zakupu, instrukcja przelewu) daje
 * `pobierzZamowienie` z `@/lib/zamowienie` — to samo źródło co strona potwierdzenia. Tu jest tylko
 * to, czego tamten widok nie ma: zdjęcia i odnośniki produktów oraz dane przesyłki.
 *
 * Dostęp jak w szablonie: zapytania idą z `user` i `overrideAccess: false`, a do tego warunek
 * `customer = user.id`, więc klient widzi tylko własne zamówienia. Sprawdzenie logowania jest
 * w każdej stronie konta (układ nie renderuje się ponownie przy przejściu między stronami).
 */
import configPromise from '@payload-config'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getPayload, type Payload } from 'payload'
import { cache } from 'react'

import { pozycjeKoszyka } from '@/lib/sklep/koszyk'
import { adresSledzenia } from '@/lib/sklep/sledzenie'
import type { Zdjecie } from '@/lib/sklep/typy'
import type { Address, Order, User } from '@/payload-types'

interface Sesja {
  payload: Payload
  klient: User | null
}

interface SesjaKlienta {
  payload: Payload
  klient: User
}

/** Zalogowany klient z ciasteczka (jedno zapytanie na żądanie dzięki `cache`). */
export const zalogowanyKlient = cache(async (): Promise<Sesja> => {
  const payload = await getPayload({ config: configPromise })
  const { user } = await payload.auth({ headers: await headers() })
  return { payload, klient: user ?? null }
})

/** Klient albo przekierowanie na logowanie z powrotem na `sciezka`. */
export async function wymagajKlienta(sciezka: string): Promise<SesjaKlienta> {
  const { payload, klient } = await zalogowanyKlient()
  if (!klient) redirect(`/logowanie?powrot=${encodeURIComponent(sciezka)}`)
  return { payload, klient }
}

/** Pola zamówienia potrzebne na liście (bez tokenu dostępu, adresu i historii). */
export type ZamowienieNaLiscie = Pick<
  Order,
  'id' | 'numer' | 'status' | 'amount' | 'items' | 'createdAt'
>

/** Zamówienia klienta od najnowszego; `limit` 0 oznacza wszystkie. */
export async function zamowieniaKlienta(
  { payload, klient }: SesjaKlienta,
  limit = 0,
): Promise<ZamowienieNaLiscie[]> {
  const wynik = await payload.find({
    collection: 'orders',
    user: klient,
    overrideAccess: false,
    depth: 0,
    limit,
    pagination: false,
    sort: '-createdAt',
    where: { customer: { equals: klient.id } },
    select: { numer: true, status: true, amount: true, items: true, createdAt: true },
  })
  return wynik.docs.map((z) => ({
    id: z.id,
    numer: z.numer,
    status: z.status,
    amount: z.amount,
    items: z.items,
    createdAt: z.createdAt,
  }))
}

/**
 * Adresy klienta na pierwsze wyświetlenie. Wtyczka sklepu (`useAddresses`) wczytuje je dopiero
 * w przeglądarce i przy pustej liście zostawia `undefined`, więc bez tego nie da się odróżnić
 * „brak adresów” od „jeszcze wczytuję”.
 */
export async function adresyKlienta({ payload, klient }: SesjaKlienta): Promise<Address[]> {
  const wynik = await payload.find({
    collection: 'addresses',
    user: klient,
    overrideAccess: false,
    depth: 0,
    limit: 0,
    pagination: false,
    where: { customer: { equals: klient.id } },
  })
  return wynik.docs
}

const ID_ZAMOWIENIA = /^\d{1,12}$/

/** Zdjęcie i adres produktu dla pozycji zamówienia; `null`, gdy produktu nie ma już w ofercie. */
export interface ProduktPozycji {
  slug: string
  kolorId: string | null
  zdjecie: Zdjecie | null
}

export interface DodatkiZamowienia {
  /** Ta sama kolejność co `items` zamówienia (i `pozycje` w `ZamowienieWidok`). */
  produkty: (ProduktPozycji | null)[]
  przesylka: {
    przewoznik: string | null
    numer: string | null
    /** Strona śledzenia u przewoźnika (`adresSledzenia`) albo null. */
    adresSledzenia: string | null
  } | null
}

/**
 * Dodatki do widoku zamówienia klienta albo `null`, gdy zamówienie nie należy do zalogowanego
 * klienta lub nie istnieje (strona konta pokazuje wtedy 404 — także administratorowi).
 */
export async function dodatkiZamowieniaKlienta(
  { payload, klient }: SesjaKlienta,
  id: string,
): Promise<DodatkiZamowienia | null> {
  if (!ID_ZAMOWIENIA.test(id)) return null
  const {
    docs: [zamowienie],
  } = await payload.find({
    collection: 'orders',
    user: klient,
    overrideAccess: false,
    depth: 2,
    limit: 1,
    pagination: false,
    where: { and: [{ id: { equals: id } }, { customer: { equals: klient.id } }] },
    select: { items: true, customer: true, przesylka: true, dostawa: true },
  })
  if (!zamowienie) return null
  const wlasciciel =
    typeof zamowienie.customer === 'object' ? zamowienie.customer?.id : zamowienie.customer
  if (wlasciciel !== klient.id) return null

  const produkty = (zamowienie.items ?? []).map((pozycja): ProduktPozycji | null => {
    // Pozycja zamówienia ma ten sam kształt (produkt, wariant, ilość) co pozycja koszyka.
    const rzecz = pozycjeKoszyka({ items: [pozycja] })[0]
    return rzecz ? { slug: rzecz.slug, kolorId: rzecz.kolor?.id ?? null, zdjecie: rzecz.zdjecie } : null
  })
  const { przewoznik, numer } = zamowienie.przesylka ?? {}
  return {
    produkty,
    przesylka:
      przewoznik || numer
        ? {
            przewoznik: przewoznik ?? null,
            numer: numer ?? null,
            adresSledzenia: adresSledzenia({
              przewoznik,
              numer,
              nazwaDostawy: zamowienie.dostawa?.nazwa,
            }),
          }
        : null,
  }
}
