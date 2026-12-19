// @vitest-environment node
/**
 * Scalanie koszyka gościa z koszykiem konta (`scalanieKoszyka`, `POST /api/carts/:id/merge`):
 * walidacja wejścia, tylko niezamówiony koszyk gościa jako źródło, różne koszyki, cudzy koszyk
 * niedostępny, koszyk zamówiony bez zmian, a do celu trafiają tylko produkt, wariant i ilość.
 */
import { createLocalReq, type Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { scalanieKoszyka } from '@/collections/KoszykiNapis'
import type { Cart, User } from '@/payload-types'

import {
  administrator,
  koszykGoscia,
  koszykKlienta,
  nowyKlient,
  payloadTestowy,
} from '../../helpers/zamowienia'

let payload: Payload

const DOBRY_SEKRET_FORMAT = 'a'.repeat(40)

async function scal(
  uzytkownik: User,
  idCelu: unknown,
  dane: Record<string, unknown>,
): Promise<Response> {
  const req = await createLocalReq({ user: uzytkownik }, payload)
  req.routeParams = { id: idCelu as string }
  req.data = dane
  return scalanieKoszyka.handler(req)
}

const koszyk = (id: number | string): Promise<Cart | null> =>
  payload.findByID({ collection: 'carts', id, depth: 0, overrideAccess: true, disableErrors: true })

const ilosci = async (id: number | string): Promise<number[]> =>
  (await koszyk(id))?.items?.map((p) => p.quantity) ?? []

beforeAll(async () => {
  payload = await payloadTestowy()
})

describe('scalanie koszyka: walidacja wejścia', () => {
  it.each([
    ['brak identyfikatora źródła', { sourceSecret: DOBRY_SEKRET_FORMAT }],
    [
      'identyfikator jako obiekt',
      { sourceCartID: { equals: 1 }, sourceSecret: DOBRY_SEKRET_FORMAT },
    ],
    [
      'identyfikator z doklejonym tekstem',
      { sourceCartID: '1 OR 1=1', sourceSecret: DOBRY_SEKRET_FORMAT },
    ],
    ['sekret jako obiekt', { sourceCartID: 1, sourceSecret: { not_equals: 'x' } }],
    ['sekret za długi', { sourceCartID: 1, sourceSecret: 'a'.repeat(5000) }],
    ['sekret w złym formacie', { sourceCartID: 1, sourceSecret: 'Z'.repeat(40) }],
  ])('%s → 400', async (_opis, dane) => {
    const klient = await nowyKlient(payload, 'scal-walidacja')
    const cel = await koszykKlienta(payload, klient)
    const odp = await scal(klient, cel.id, dane)
    expect(odp.status).toBe(400)
    expect(await ilosci(cel.id)).toEqual([1])
  })

  it('cel o niepoprawnym identyfikatorze → 400', async () => {
    const klient = await nowyKlient(payload, 'scal-cel')
    const { koszyk: gosc, sekret } = await koszykGoscia(payload)
    const odp = await scal(klient, '../1', { sourceCartID: gosc.id, sourceSecret: sekret })
    expect(odp.status).toBe(400)
    expect(await koszyk(gosc.id)).not.toBeNull()
  })
})

describe('scalanie koszyka: źródło i cel', () => {
  it('źródło równe celowi → 400, koszyk nie znika (wcześniej: podwojone pozycje i usunięty koszyk)', async () => {
    const admin = await administrator(payload)
    const { koszyk: gosc, sekret } = await koszykGoscia(payload)
    const odp = await scal(admin, gosc.id, { sourceCartID: gosc.id, sourceSecret: sekret })
    expect(odp.status).toBe(400)
    expect(await ilosci(gosc.id)).toEqual([1])
  })

  it('koszyk gościa już zamówiony nie jest scalany ani usuwany → 404', async () => {
    const klient = await nowyKlient(payload, 'scal-zamowiony')
    const cel = await koszykKlienta(payload, klient)
    const { koszyk: gosc, sekret } = await koszykGoscia(payload, 2)
    await payload.update({
      collection: 'carts',
      id: gosc.id,
      data: { purchasedAt: new Date().toISOString() },
      overrideAccess: true,
    })
    const odp = await scal(klient, cel.id, { sourceCartID: gosc.id, sourceSecret: sekret })
    expect(odp.status).toBe(404)
    expect(await ilosci(cel.id)).toEqual([1])
    expect(await ilosci(gosc.id)).toEqual([2])
  })

  it('źródłem nie może być koszyk przypisany do klienta, nawet ze znanym sekretem → 404', async () => {
    const wlasciciel = await nowyKlient(payload, 'scal-wlasciciel')
    const napastnik = await nowyKlient(payload, 'scal-napastnik')
    const cel = await koszykKlienta(payload, napastnik)
    const { koszyk: obcy, sekret } = await koszykGoscia(payload, 3)
    await payload.update({
      collection: 'carts',
      id: obcy.id,
      data: { customer: wlasciciel.id },
      overrideAccess: true,
    })
    const odp = await scal(napastnik, cel.id, { sourceCartID: obcy.id, sourceSecret: sekret })
    expect(odp.status).toBe(404)
    expect(await ilosci(cel.id)).toEqual([1])
    expect(await ilosci(obcy.id)).toEqual([3])
  })

  it('cel zamówiony: klient go nie zmieni (409), koszyk gościa zostaje', async () => {
    const klient = await nowyKlient(payload, 'scal-cel-zamowiony')
    const cel = await koszykKlienta(payload, klient)
    await payload.update({
      collection: 'carts',
      id: cel.id,
      data: { purchasedAt: new Date().toISOString() },
      overrideAccess: true,
    })
    const { koszyk: gosc, sekret } = await koszykGoscia(payload)
    await expect(
      scal(klient, cel.id, { sourceCartID: gosc.id, sourceSecret: sekret }),
    ).rejects.toMatchObject({ status: 409 })
    expect(await ilosci(cel.id)).toEqual([1])
    expect(await ilosci(gosc.id)).toEqual([1])
  })

  it('poprawne scalenie przenosi tylko pozycje i usuwa koszyk gościa; cenę liczy serwer', async () => {
    const klient = await nowyKlient(payload, 'scal-ok')
    const cel = await koszykKlienta(payload, klient)
    const { koszyk: gosc, sekret } = await koszykGoscia(payload, 2)
    const odp = await scal(klient, cel.id, { sourceCartID: gosc.id, sourceSecret: sekret })
    expect(odp.status).toBe(200)
    const po = await koszyk(cel.id)
    expect(po?.items?.map((p) => p.quantity)).toEqual([3])
    expect(po?.customer).toBe(klient.id)
    // Cena z bazy (wazon 24 cm: 119,00 zł), nie z koszyka gościa.
    expect(po?.subtotal).toBe(3 * 11900)
    expect(await koszyk(gosc.id)).toBeNull()
  })
})
