// @vitest-environment node
/**
 * Przegląd bezpieczeństwa: historia wersji i szkice tylko dla administratora.
 * Payload bez `access.readVersions` wpuszcza każdego zalogowanego, a rejestracja klientów jest
 * publiczna — `/api/products/versions` oddawało szkice, nieopublikowane produkty i historię cen.
 */
import { randomUUID } from 'crypto'
import type { Payload, PayloadRequest } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import config from '@/payload.config'
import { MAKS_LIMIT_REST } from '@/lib/bezpieczenstwo/limityDanych'
import { wyczyscLimity } from '@/lib/bezpieczenstwo/limitProb'
import type { User } from '@/payload-types'
import { rest, zalogujRest } from '../../helpers/rest'
import { payloadTestowy } from '../../helpers/zamowienia'

let payload: Payload
let tokenKlienta: string
let tokenAdmina: string

async function kontoZTokenem(rola: 'admin' | 'customer', ip: string): Promise<string> {
  const haslo = `Haslo-${randomUUID()}`
  const user = await payload.create({
    collection: 'users',
    data: {
      email: `${rola}-${randomUUID().slice(0, 8)}@test.local`,
      password: haslo,
      roles: [rola],
    },
    overrideAccess: true,
  })
  return zalogujRest(user.email, haslo, ip)
}

beforeAll(async () => {
  payload = await payloadTestowy()
  wyczyscLimity()
  tokenKlienta = await kontoZTokenem('customer', '10.7.1.1')
  tokenAdmina = await kontoZTokenem('admin', '10.7.1.2')
})

/** Zapytanie z podanym użytkownikiem — tyle, ile funkcje dostępu czytają z `req`. */
const zadanie = (user: Partial<User> | null) => ({ req: { user } as unknown as PayloadRequest })

describe('konfiguracja: każda kolekcja i global z wersjami ma readVersions tylko dla administratora', () => {
  it('readVersions jest ustawione i odmawia gościowi oraz klientowi', async () => {
    const gotowa = await config
    const zWersjami = [
      ...gotowa.collections
        .filter((k) => k.versions)
        .map((k) => ({ slug: k.slug, access: k.access })),
      ...gotowa.globals.filter((g) => g.versions).map((g) => ({ slug: g.slug, access: g.access })),
    ]
    // Produkty i warianty z wtyczki ecommerce mają szkice — bez nich test nic by nie sprawdzał.
    expect(zWersjami.map((k) => k.slug)).toEqual(expect.arrayContaining(['products', 'variants']))
    for (const { slug, access } of zWersjami) {
      const odczyt = access.readVersions
      expect(typeof odczyt, `${slug}: brak readVersions`).toBe('function')
      expect(await odczyt!(zadanie(null) as never), `${slug}: gość`).toBe(false)
      expect(await odczyt!(zadanie({ roles: ['customer'] }) as never), `${slug}: klient`).toBe(
        false,
      )
      expect(await odczyt!(zadanie({ roles: ['admin'] }) as never), `${slug}: administrator`).toBe(
        true,
      )
    }
  })
})

describe('REST /versions', () => {
  it.each(['products', 'variants'])('gość dostaje odmowę na /api/%s/versions', async (slug) => {
    expect((await rest('GET', `/${slug}/versions`)).status).toBe(403)
  })

  it.each(['products', 'variants'])('klient dostaje odmowę na /api/%s/versions', async (slug) => {
    const odp = await rest('GET', `/${slug}/versions`, { token: tokenKlienta })
    expect(odp.status).toBe(403)
  })

  it('klient nie czyta pojedynczej wersji produktu po id', async () => {
    const wersje = await payload.findVersions({ collection: 'products', limit: 1, depth: 0 })
    const wersja = wersje.docs[0]
    expect(wersja, 'baza testowa powinna mieć wersje produktów').toBeTruthy()
    const odp = await rest('GET', `/products/versions/${wersja!.id}`, { token: tokenKlienta })
    expect(odp.status).toBe(403)
  })

  it.each(['products', 'variants'])('administrator czyta /api/%s/versions', async (slug) => {
    const odp = await rest('GET', `/${slug}/versions?limit=5`, { token: tokenAdmina })
    expect(odp.status).toBe(200)
    expect(odp.json.limit).toBe(5)
  })

  it.each(['?limit=0', '?pagination=false', '?limit=100000'])(
    'administrator: /api/products/versions%s ma stronę najwyżej MAKS_LIMIT_REST',
    async (zapytanie) => {
      const odp = await rest('GET', `/products/versions${zapytanie}`, { token: tokenAdmina })
      expect(odp.status).toBe(200)
      expect(odp.json.limit).toBe(MAKS_LIMIT_REST)
      expect((odp.json.docs as unknown[]).length).toBeLessThanOrEqual(MAKS_LIMIT_REST)
    },
  )

  it('Local API (panel) czyta wersje bez limitu strony', async () => {
    const wynik = await payload.findVersions({ collection: 'products', limit: 0, depth: 0 })
    expect(wynik.limit).toBe(0)
  })
})
