/**
 * Własny napis w pozycji koszyka (kolekcja `carts` z `@payloadcms/plugin-ecommerce`).
 *
 * Wtyczka zapisuje w pozycji wszystko, co klient doda do `item` w `/api/carts/:id/add-item`, ale tylko
 * pola zdefiniowane w tablicy `items` trafiają do bazy — dlatego pozycja dostaje pole `napis`.
 * Koszyk sprawdza tylko formę napisu (jedna linia, najwyżej 40 znaków, bez znaków sterujących);
 * limit i dopłatę z produktu sprawdza i liczy serwer przy składaniu zamówienia (`@/lib/zamowienie/pozycje`).
 *
 * Ten sam produkt i wariant z innym napisem to osobna pozycja: `dopasujPozycjeKoszyka` (dodawanie)
 * i własny endpoint scalania koszyka gościa z koszykiem konta (`scalanieKoszyka`) — scalanie wtyczki
 * porównuje tylko produkt i wariant, więc „ALA” i „OLA” zlałyby się w jedną pozycję.
 */
import {
  addDataAndFileToRequest,
  type Endpoint,
  type Field,
  type TextFieldSingleValidation,
} from 'payload'
import type { CartItemMatcher } from '@payloadcms/plugin-ecommerce'

import { MAKS_LIMIT_NAPISU, normalizujNapis, sprawdzNapis } from '@/lib/sklep/napis'

/** Forma napisu bez reguł produktu: limit 40 znaków, opcja „włączona”, bez wymagania. */
const FORMA_NAPISU = { etykieta: '', limit: MAKS_LIMIT_NAPISU, doplataGrosze: 0, wymagany: false }

const walidujNapisKoszyka: TextFieldSingleValidation = (wartosc) => {
  const wynik = sprawdzNapis(wartosc, FORMA_NAPISU)
  return wynik.ok ? true : wynik.blad
}

export const poleNapisuPozycji: Field = {
  name: 'napis',
  label: 'Własny napis',
  type: 'text',
  validate: walidujNapisKoszyka,
  hooks: { beforeValidate: [({ value }) => normalizujNapis(value)] },
}

/** Dokłada pole `napis` do pozycji koszyka (tablica `items` wtyczki). */
export function zNapisemWPozycjach(pole: Field): Field {
  if (pole.type === 'array' && pole.name === 'items') {
    return { ...pole, fields: [...pole.fields, poleNapisuPozycji] }
  }
  return pole
}

const idZ = (w: unknown): unknown =>
  w && typeof w === 'object' && 'id' in w ? (w as { id: unknown }).id : (w ?? null)

interface PozycjaPorownywana {
  product?: unknown
  variant?: unknown
  napis?: unknown
}

/** Ten sam produkt, wariant i napis (po przycięciu; brak napisu = pusty napis). */
const takaSamaPozycja = (a: PozycjaPorownywana, b: PozycjaPorownywana): boolean =>
  idZ(a.product) === idZ(b.product) &&
  idZ(a.variant) === idZ(b.variant) &&
  normalizujNapis(a.napis) === normalizujNapis(b.napis)

export const dopasujPozycjeKoszyka: CartItemMatcher = ({ existingItem, newItem }) =>
  takaSamaPozycja(existingItem, newItem)

type PozycjaDoScalenia = Parameters<CartItemMatcher>[0]['existingItem']

/** Sekret koszyka gościa z wtyczki: 20 losowych bajtów zapisanych szesnastkowo. */
const WZOR_SEKRETU = /^[0-9a-f]{40}$/
/** Identyfikator koszyka: liczba całkowita dodatnia (SQLite), także jako tekst z adresu. */
const WZOR_ID = /^[1-9][0-9]{0,15}$/

const poprawneId = (wartosc: unknown): wartosc is number | string =>
  (typeof wartosc === 'number' || typeof wartosc === 'string') && WZOR_ID.test(String(wartosc))

const odpowiedz = (message: string, status: number): Response =>
  Response.json({ message, success: false }, { status })

/**
 * `POST /api/carts/:id/merge` — to samo co endpoint wtyczki (koszyk gościa sprawdzony sekretem,
 * docelowy koszyk przez uprawnienia zalogowanego klienta, koszyk gościa usuwany po scaleniu), ale
 * pozycje porównuje `dopasujPozycjeKoszyka`, więc napisy się nie gubią.
 *
 * Źródłem może być tylko koszyk gościa (bez klienta), jeszcze niezamówiony — scalenie usuwa
 * źródło, a koszyk zamówienia musi zostać. Źródło i cel to różne koszyki (inaczej scalenie
 * podwoiłoby pozycje i usunęło koszyk). Przenoszone są tylko produkt, wariant, napis i ilość;
 * ceny liczy serwer przy zapisie, a liczbę i ilość pozycji pilnuje `rozmiarKoszyka`. Koszyka
 * zamówionego jako celu nie zmieni klient (`zamowionyBezZmian`). Liczbę wywołań ogranicza
 * `zLimitemKoszyka`.
 */
export const scalanieKoszyka: Endpoint = {
  method: 'post',
  path: '/:id/merge',
  handler: async (req) => {
    if (!req.user) {
      return Response.json({ message: 'Authentication required', success: false }, { status: 401 })
    }
    await addDataAndFileToRequest(req)
    const idDocelowego: unknown = req.routeParams?.id
    const dane = req.data as { sourceCartID?: unknown; sourceSecret?: unknown } | undefined
    const idZrodla = dane?.sourceCartID
    const sekret = dane?.sourceSecret
    if (
      !poprawneId(idDocelowego) ||
      !poprawneId(idZrodla) ||
      typeof sekret !== 'string' ||
      !WZOR_SEKRETU.test(sekret)
    ) {
      return odpowiedz('Nieprawidłowe żądanie scalenia koszyka.', 400)
    }
    if (String(idDocelowego) === String(idZrodla)) {
      return odpowiedz('Nie można scalić koszyka z samym sobą.', 400)
    }
    const { payload } = req
    const zrodlo = await payload.find({
      collection: 'carts',
      where: {
        and: [
          { id: { equals: idZrodla } },
          { secret: { equals: sekret } },
          { customer: { exists: false } },
          { purchasedAt: { exists: false } },
        ],
      },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      req,
    })
    const koszykGoscia = zrodlo.docs[0]
    const docelowy = koszykGoscia
      ? await payload.findByID({
          collection: 'carts',
          id: idDocelowego,
          depth: 0,
          overrideAccess: false,
          disableErrors: true,
          req,
        })
      : null
    if (!koszykGoscia || !docelowy) return odpowiedz('Nie znaleziono koszyka.', 404)

    const scalone: PozycjaDoScalenia[] = [...((docelowy.items ?? []) as PozycjaDoScalenia[])]
    for (const pozycja of (koszykGoscia.items ?? []) as PozycjaDoScalenia[]) {
      const indeks = scalone.findIndex((p) => takaSamaPozycja(p, pozycja))
      const istniejaca = indeks === -1 ? undefined : scalone[indeks]
      if (istniejaca) {
        scalone[indeks] = { ...istniejaca, quantity: istniejaca.quantity + pozycja.quantity }
      } else {
        // Tylko pola pozycji (bez `id` wiersza: w SQL pozycje innego koszyka mają własne).
        scalone.push({
          product: idZ(pozycja.product),
          variant: idZ(pozycja.variant),
          quantity: pozycja.quantity,
          ...(pozycja.napis == null ? {} : { napis: pozycja.napis }),
        } as PozycjaDoScalenia)
      }
    }
    const koszyk = await payload.update({
      collection: 'carts',
      id: idDocelowego,
      data: { items: scalone as typeof docelowy.items },
      depth: 0,
      overrideAccess: false,
      req,
    })
    try {
      await payload.delete({ collection: 'carts', id: koszykGoscia.id, overrideAccess: true, req })
    } catch {
      // Jak we wtyczce: scalenie się udało, koszyk gościa mógł już zniknąć.
    }
    return Response.json({ cart: koszyk, message: 'Scalono koszyki.', success: true })
  },
}

/** Podmienia endpoint scalania wtyczki na `scalanieKoszyka`. */
export function zScalaniemZNapisem(
  endpoints: Endpoint[] | false | undefined,
): Endpoint[] | false | undefined {
  if (!endpoints) return endpoints
  return endpoints.map((e) =>
    e.method === 'post' && e.path === '/:id/merge' ? scalanieKoszyka : e,
  )
}
