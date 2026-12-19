// @vitest-environment node
/**
 * Limity danych: publiczny REST z górnym limitem strony i głębokości, pola
 * tekstowe kont i adresów z `maxLength`, limit liczby adresów na konto klienta.
 */
import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import config from '@/payload.config'
import {
  MAKS_ADRESOW_NA_KONTO,
  MAKS_DLUGOSC_TEKSTU,
  MAKS_GLEBOKOSC,
  MAKS_LIMIT_REST,
} from '@/lib/bezpieczenstwo/limityDanych'
import { rest } from '../../helpers/rest'
import { administrator, nowyKlient, payloadTestowy } from '../../helpers/zamowienia'

let payload: Payload

beforeAll(async () => {
  payload = await payloadTestowy()
})

const adres = (klient: number, zmiany: Record<string, unknown> = {}) => ({
  customer: klient,
  firstName: 'Anna',
  lastName: 'Nowak',
  addressLine1: 'Długa 1',
  city: 'Kraków',
  postalCode: '30-001',
  country: 'PL' as const,
  ...zmiany,
})

describe('publiczny REST', () => {
  it.each(['?limit=0', '?limit=100000', '?pagination=false', '?limit=101'])(
    'GET /api/products%s: strona najwyżej MAKS_LIMIT_REST dokumentów',
    async (zapytanie) => {
      const odp = await rest('GET', `/products${zapytanie}`)
      expect(odp.status).toBe(200)
      expect(odp.json.limit).toBe(MAKS_LIMIT_REST)
      expect((odp.json.docs as unknown[]).length).toBeLessThanOrEqual(MAKS_LIMIT_REST)
    },
  )

  it('rozsądny limit zostaje bez zmian; maxDepth ustawione na 2', async () => {
    const odp = await rest('GET', '/products?limit=5')
    expect(odp.json.limit).toBe(5)
    expect((await config).maxDepth).toBe(MAKS_GLEBOKOSC)
    expect(MAKS_GLEBOKOSC).toBe(2)
  })

  it('Local API (witryna, panel) nie jest ograniczany', async () => {
    const wynik = await payload.find({ collection: 'products', limit: 0, depth: 0 })
    expect(wynik.limit).toBe(0)
  })
})

describe('konta i adresy', () => {
  it('imię i nazwisko konta oraz pola adresu mają maxLength', async () => {
    const klient = await nowyKlient(payload)
    const zaDlugie = 'x'.repeat(MAKS_DLUGOSC_TEKSTU + 1)
    await expect(
      payload.update({ collection: 'users', id: klient.id, data: { name: zaDlugie } }),
    ).rejects.toThrow()
    await expect(
      payload.create({
        collection: 'addresses',
        data: adres(klient.id, { addressLine1: zaDlugie }),
      }),
    ).rejects.toThrow()
    const ok = await payload.create({
      collection: 'addresses',
      data: adres(klient.id, { addressLine1: 'x'.repeat(MAKS_DLUGOSC_TEKSTU) }),
    })
    expect(ok.id).toBeTruthy()
  })

  it(`klient ma najwyżej ${MAKS_ADRESOW_NA_KONTO} adresów; administrator bez limitu`, async () => {
    const klient = await nowyKlient(payload)
    for (let i = 0; i < MAKS_ADRESOW_NA_KONTO; i++) {
      await payload.create({
        collection: 'addresses',
        data: adres(klient.id, { title: `Adres ${i}` }),
        user: klient,
        overrideAccess: false,
      })
    }
    await expect(
      payload.create({
        collection: 'addresses',
        data: adres(klient.id),
        user: klient,
        overrideAccess: false,
      }),
    ).rejects.toThrow(/najwyżej/)
    const admin = await administrator(payload)
    const odAdmina = await payload.create({
      collection: 'addresses',
      data: adres(klient.id),
      user: admin,
      overrideAccess: false,
    })
    expect(odAdmina.id).toBeTruthy()
  })
})
