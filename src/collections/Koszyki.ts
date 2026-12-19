/**
 * Koszyki — zawężenie kolekcji `carts` z `@payloadcms/plugin-ecommerce`.
 * Wtyczka pozwala właścicielowi koszyka (albo gościowi z sekretem) zapisywać każde pole. Dwa pola
 * nie mogą być ustawiane przez klienta:
 * - `purchasedAt` — znacznik „koszyk zamówiony”; wyczyszczenie go pozwalałoby obejść blokadę ponownego
 *   zamówienia. Ustawia go tylko serwer (src/lib/zamowienie/zajecieKoszyka.ts) albo administrator;
 * - `customer` — klient może przypisać koszyk tylko sobie (tak robi provider wtyczki po zalogowaniu);
 *   gość nie może podpiąć koszyka pod cudze konto.
 * Pole, do którego brak dostępu, Payload po cichu pomija przy zapisie.
 * Pozycji koszyka już zamówionego (`purchasedAt`) klient nie zmienia (`zamowionyBezZmian`): produkt
 * dodany do niego przepadał bez śladu, bo witryna i tak przechodzi na nowy koszyk.
 *
 * W panelu koszyki są ukryte: to dane robocze klientów, sprzedawca nic z nimi nie robi.
 */
import { APIError, type CollectionBeforeChangeHook, type FieldAccess, type Field } from 'payload'
import type { CollectionOverride } from '@payloadcms/plugin-ecommerce/types'

import { adminOnlyFieldAccess } from '@/access/adminOnlyFieldAccess'
import { checkRole } from '@/access/utilities'
import type { User } from '@/payload-types'
import { limitZmianKoszyka, rozmiarKoszyka, zLimitemKoszyka } from './KoszykiLimity'
import { zNapisemWPozycjach, zScalaniemZNapisem } from './KoszykiNapis'

const idZ = (w: unknown): string | null => {
  if (typeof w === 'number' || typeof w === 'string') return String(w)
  if (w && typeof w === 'object' && 'id' in w) return String((w as { id: number | string }).id)
  return null
}

/** Administrator — dowolnie; zalogowany klient — tylko siebie; gość — wcale. */
const tylkoSiebie: FieldAccess = ({ req: { user }, data, siblingData }) => {
  if (!user) return false
  if (checkRole(['admin'], user as User)) return true
  const nowa = idZ(siblingData?.customer ?? data?.customer)
  return nowa === null || nowa === String(user.id)
}

export const KOMUNIKAT_KOSZYKA_ZAMOWIONEGO =
  'Ten koszyk jest już zamówiony. Odśwież stronę — produkty trafią do nowego koszyka.'

/**
 * Pozycje koszyka zamówionego zmienia tylko kod serwera (lokalne API) albo administrator.
 * Endpointy wtyczki (`add-item`, `update-item`, `remove-item`, `clear`, `merge`) i `PATCH` klienta
 * dostają 409 — wcześniej `add-item` dopisywał produkt do koszyka, z którego powstało już zamówienie.
 */
export const zamowionyBezZmian: CollectionBeforeChangeHook = ({ data, operation, originalDoc, req }) => {
  if (operation !== 'update' || !originalDoc?.purchasedAt) return data
  if (req.payloadAPI === 'local' && !req.user) return data
  if (req.user && checkRole(['admin'], req.user as User)) return data
  if ((data as { items?: unknown } | undefined)?.items === undefined) return data
  throw new APIError(KOMUNIKAT_KOSZYKA_ZAMOWIONEGO, 409, undefined, true)
}

const zawez = (pole: Field): Field => {
  if (pole.type === 'date' && pole.name === 'purchasedAt') {
    return {
      ...pole,
      access: { ...pole.access, create: adminOnlyFieldAccess, update: adminOnlyFieldAccess },
    }
  }
  if (pole.type === 'relationship' && pole.name === 'customer') {
    return { ...pole, access: { ...pole.access, create: tylkoSiebie, update: tylkoSiebie } }
  }
  return pole
}

export const KoszykiOverride: CollectionOverride = ({ defaultCollection }) => ({
  ...defaultCollection,
  labels: { singular: 'Koszyk', plural: 'Koszyki' },
  admin: { ...defaultCollection.admin, hidden: true },
  hooks: {
    ...defaultCollection.hooks,
    // Limity A-02 (./KoszykiLimity.ts): na adres IP i rozmiar koszyka — przed hookiem wtyczki.
    beforeOperation: [...(defaultCollection.hooks?.beforeOperation ?? []), limitZmianKoszyka],
    beforeValidate: [rozmiarKoszyka, ...(defaultCollection.hooks?.beforeValidate ?? [])],
    beforeChange: [...(defaultCollection.hooks?.beforeChange ?? []), zamowionyBezZmian],
  },
  endpoints: zLimitemKoszyka(zScalaniemZNapisem(defaultCollection.endpoints)),
  fields: defaultCollection.fields.map(zawez).map(zNapisemWPozycjach),
})
