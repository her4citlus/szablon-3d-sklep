// @vitest-environment node
/**
 * Koszyk zamówiony (`purchasedAt`) — klient nie zmienia jego pozycji (`zamowionyBezZmian`
 * w `src/collections/Koszyki.ts`). Wcześniej `add-item` dopisywał produkt do koszyka, z którego
 * powstało już zamówienie, a witryna zaraz potem przechodziła na nowy koszyk: produkt znikał
 * bez komunikatu (wyścig opisany w `tests/e2e/dodatkowe/konto.spec.ts`).
 */
import { randomUUID } from 'node:crypto'

import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { KOMUNIKAT_KOSZYKA_ZAMOWIONEGO } from '@/collections/Koszyki'
import type { Cart, User } from '@/payload-types'

import { rest, zalogujRest } from '../../helpers/rest'
import { administrator, payloadTestowy, wariantWazonu24 } from '../../helpers/zamowienia'

let payload: Payload
let wazon: { produkt: number; wariant: number }
let klient: User
let token: string

const IP = '10.0.77.1'

async function koszykZamowionyKlienta(): Promise<Cart> {
  const koszyk = await payload.create({
    collection: 'carts',
    data: {
      items: [{ product: wazon.produkt, variant: wazon.wariant, quantity: 1 }],
      currency: 'PLN',
      customer: klient.id,
    },
    overrideAccess: true,
    depth: 0,
  })
  return payload.update({
    collection: 'carts',
    id: koszyk.id,
    data: { purchasedAt: new Date().toISOString() },
    overrideAccess: true,
    depth: 0,
  })
}

const ilosci = async (id: number): Promise<number[]> =>
  (await payload.findByID({ collection: 'carts', id, depth: 0, overrideAccess: true })).items?.map(
    (p) => p.quantity,
  ) ?? []

beforeAll(async () => {
  payload = await payloadTestowy()
  wazon = await wariantWazonu24(payload)
  const haslo = `Haslo-${randomUUID()}`
  klient = await payload.create({
    collection: 'users',
    data: {
      email: `zamowiony-${randomUUID().slice(0, 8)}@test.local`,
      password: haslo,
      name: 'zamowiony',
      roles: ['customer'],
    },
    overrideAccess: true,
  })
  token = await zalogujRest(klient.email, haslo, IP)
})

describe('koszyk zamówiony: klient nie zmienia pozycji', () => {
  it('add-item do własnego koszyka zamówionego → 409 z komunikatem, pozycje bez zmian', async () => {
    const koszyk = await koszykZamowionyKlienta()
    const odp = await rest('POST', `/carts/${koszyk.id}/add-item`, {
      token,
      naglowki: { 'x-forwarded-for': IP },
      body: { item: { product: wazon.produkt, variant: wazon.wariant }, quantity: 1 },
    })
    expect(odp.status).toBe(409)
    expect(JSON.stringify(odp.json)).toContain(KOMUNIKAT_KOSZYKA_ZAMOWIONEGO)
    expect(await ilosci(koszyk.id)).toEqual([1])
  })

  it('PATCH pozycji własnego koszyka zamówionego → 409, pozycje bez zmian', async () => {
    const koszyk = await koszykZamowionyKlienta()
    const odp = await rest('PATCH', `/carts/${koszyk.id}`, {
      token,
      naglowki: { 'x-forwarded-for': IP },
      body: { items: [{ product: wazon.produkt, variant: wazon.wariant, quantity: 5 }] },
    })
    expect(odp.status).toBe(409)
    expect(await ilosci(koszyk.id)).toEqual([1])
  })

  it('add-item do koszyka niezamówionego działa jak dotąd', async () => {
    const koszyk = await payload.create({
      collection: 'carts',
      data: {
        items: [{ product: wazon.produkt, variant: wazon.wariant, quantity: 1 }],
        currency: 'PLN',
        customer: klient.id,
      },
      overrideAccess: true,
      depth: 0,
    })
    const odp = await rest('POST', `/carts/${koszyk.id}/add-item`, {
      token,
      naglowki: { 'x-forwarded-for': IP },
      body: { item: { product: wazon.produkt, variant: wazon.wariant }, quantity: 1 },
    })
    expect(odp.status).toBe(200)
    expect(await ilosci(koszyk.id)).toEqual([2])
  })

  it('administrator i kod serwera (lokalne API) nadal mogą zmienić pozycje', async () => {
    const koszyk = await koszykZamowionyKlienta()
    const pozycje = [{ product: wazon.produkt, variant: wazon.wariant, quantity: 3 }]
    await payload.update({
      collection: 'carts',
      id: koszyk.id,
      data: { items: pozycje },
      overrideAccess: true,
    })
    expect(await ilosci(koszyk.id)).toEqual([3])
    await payload.update({
      collection: 'carts',
      id: koszyk.id,
      data: { items: [{ ...pozycje[0]!, quantity: 4 }] },
      overrideAccess: false,
      user: await administrator(payload),
    })
    expect(await ilosci(koszyk.id)).toEqual([4])
  })
})
