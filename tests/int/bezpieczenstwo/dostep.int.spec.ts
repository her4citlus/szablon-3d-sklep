// @vitest-environment node
/**
 * Kontrola dostępu przez REST (te same handlery co `/api/*`): gość, klient A/B, role, stara ścieżka Stripe.
 */
import { randomUUID } from 'crypto'
import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import config from '@/payload.config'
import { wyczyscLimity } from '@/lib/bezpieczenstwo/limitProb'
import { zapytajZamowienie } from '@/lib/zamowienie/zapytania'
import type { Order, User } from '@/payload-types'
import { rest, zalogujRest } from '../../helpers/rest'
import {
  daneZamowienia,
  koszykGoscia,
  koszykKlienta,
  payloadTestowy,
  zamowienieGoscia,
  zloz,
} from '../../helpers/zamowienia'

let payload: Payload

interface Klient {
  user: User
  haslo: string
  token: string
  zamowienie: Order
}

async function klientZZamowieniem(imie: string): Promise<Klient> {
  const haslo = `Haslo-${randomUUID()}`
  const user = await payload.create({
    collection: 'users',
    data: {
      email: `${imie}-${randomUUID().slice(0, 8)}@test.local`,
      password: haslo,
      roles: ['customer'],
    },
    overrideAccess: true,
  })
  const koszyk = await koszykKlienta(payload, user)
  const wynik = await zloz(payload, daneZamowienia({ id: koszyk.id }, { email: user.email }), {
    uzytkownik: user,
  })
  if (wynik.tresc.rodzaj !== 'instrukcja') throw new Error(JSON.stringify(wynik.tresc))
  const zamowienie = await payload.findByID({
    collection: 'orders',
    id: wynik.tresc.zamowienie.id,
    depth: 0,
  })
  const token = await zalogujRest(user.email, haslo, `10.1.${Math.floor(Math.random() * 250)}.1`)
  return { user, haslo, token, zamowienie }
}

let a: Klient
let b: Klient
let goscia: Order

beforeAll(async () => {
  payload = await payloadTestowy()
  wyczyscLimity()
  a = await klientZZamowieniem('a')
  b = await klientZZamowieniem('b')
  goscia = await zamowienieGoscia(payload)
})

describe('gość (bez logowania)', () => {
  it.each(['orders', 'transactions', 'users', 'addresses'])(
    'nie czyta listy %s',
    async (kolekcja) => {
      const odp = await rest('GET', `/${kolekcja}`)
      expect(odp.status).toBe(403)
    },
  )

  it('nie czyta zamówienia po id ani przez GraphQL-owy odpowiednik REST', async () => {
    expect((await rest('GET', `/orders/${goscia.id}`)).status).toBe(403)
    expect((await rest('GET', `/transactions`)).status).toBe(403)
  })

  it('nie czyta cudzego koszyka bez sekretu ani ze złym sekretem', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload)
    expect((await rest('GET', `/carts/${koszyk.id}`)).status).toBe(403)
    expect((await rest('GET', `/carts/${koszyk.id}?secret=${'0'.repeat(40)}`)).status).toBe(404)
    const lista = await rest('GET', `/carts`)
    expect(lista.status).toBe(403)
    // Kontrola: z właściwym sekretem koszyk jest dostępny, ale samego sekretu odpowiedź nie zawiera.
    const swoj = await rest('GET', `/carts/${koszyk.id}?secret=${sekret}`)
    expect(swoj.status).toBe(200)
    expect(swoj.json.secret).toBeUndefined()
  })

  it('nie może utworzyć zamówienia ani transakcji przez REST', async () => {
    expect(
      (await rest('POST', '/orders', { body: { amount: 1, status: 'oplacone' } })).status,
    ).toBe(403)
    expect(
      (await rest('POST', '/transactions', { body: { amount: 1, status: 'succeeded' } })).status,
    ).toBe(403)
  })

  it('czyta swoje zamówienie wyłącznie z poprawnym tokenem', async () => {
    expect(await zapytajZamowienie(payload, goscia.id)).toBeNull()
    expect(await zapytajZamowienie(payload, goscia.id, { token: randomUUID() })).toBeNull()
    expect(await zapytajZamowienie(payload, goscia.id, { token: '' })).toBeNull()
    const widok = await zapytajZamowienie(payload, goscia.id, { token: goscia.accessToken })
    expect(widok?.numer).toBe(goscia.numer)
    expect(widok?.kwotaRazemGrosze).toBe(13599)
    expect(widok?.instrukcjaPrzelewu?.tytul).toBe(goscia.numer)
    // Token jednego zamówienia nie otwiera innego.
    expect(
      await zapytajZamowienie(payload, a.zamowienie.id, { token: goscia.accessToken }),
    ).toBeNull()
  })
})

describe('klient A i klient B', () => {
  it('A widzi na liście tylko swoje zamówienia', async () => {
    const odp = await rest('GET', '/orders', { token: a.token })
    expect(odp.status).toBe(200)
    const docs = odp.json.docs as Order[]
    expect(docs.length).toBeGreaterThan(0)
    expect(
      docs.every(
        (d) => (typeof d.customer === 'object' ? d.customer?.id : d.customer) === a.user.id,
      ),
    ).toBe(true)
    expect(docs.some((d) => d.id === b.zamowienie.id)).toBe(false)
  })

  it('A nie czyta zamówienia B po id (REST i strona potwierdzenia)', async () => {
    expect((await rest('GET', `/orders/${b.zamowienie.id}`, { token: a.token })).status).toBe(404)
    expect(await zapytajZamowienie(payload, b.zamowienie.id, { uzytkownik: a.user })).toBeNull()
    expect(await zapytajZamowienie(payload, a.zamowienie.id, { uzytkownik: a.user })).not.toBeNull()
  })

  it('A nie czyta danych konta B ani listy transakcji', async () => {
    expect((await rest('GET', `/users/${b.user.id}`, { token: a.token })).status).toBe(404)
    expect((await rest('GET', '/transactions', { token: a.token })).status).toBe(403)
  })

  it('klient nie może oznaczyć swojego zamówienia jako opłacone ani zmienić kwoty', async () => {
    const odp = await rest('PATCH', `/orders/${a.zamowienie.id}`, {
      token: a.token,
      body: { status: 'oplacone', amount: 1 },
    })
    expect(odp.status).toBe(403)
    const po = await payload.findByID({ collection: 'orders', id: a.zamowienie.id, depth: 0 })
    expect(po.status).toBe('oczekuje-na-platnosc')
    expect(po.amount).toBe(13599)
  })

  it('klient nie może utworzyć zamówienia ani transakcji', async () => {
    expect((await rest('POST', '/orders', { token: a.token, body: { amount: 1 } })).status).toBe(
      403,
    )
    expect(
      (await rest('POST', '/transactions', { token: a.token, body: { amount: 1 } })).status,
    ).toBe(403)
  })
})

describe('pola koszyka zapisywane tylko przez serwer', () => {
  it('gość z sekretem nie wyczyści „zamówiony” ani nie przypisze koszyka cudzemu kontu', async () => {
    const z = await zamowienieGoscia(payload)
    const koszykId = typeof z.koszyk === 'object' && z.koszyk ? z.koszyk.id : (z.koszyk as number)
    const koszyk = await payload.findByID({ collection: 'carts', id: koszykId, overrideAccess: true })
    const sekret = (koszyk as typeof koszyk & { secret?: string }).secret
    expect(koszyk.purchasedAt).toBeTruthy()

    const odp = await rest('PATCH', `/carts/${koszykId}?secret=${sekret}`, {
      body: { purchasedAt: null, customer: b.user.id },
    })
    expect(odp.status).toBeLessThan(500)
    const po = await payload.findByID({ collection: 'carts', id: koszykId, depth: 0, overrideAccess: true })
    expect(po.purchasedAt).toBeTruthy()
    expect(po.customer ?? null).toBeNull()
  })

  it('klient nie przypisze swojego koszyka innemu klientowi, ale może przypisać go sobie', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload)
    const cudzy = await rest('PATCH', `/carts/${koszyk.id}?secret=${sekret}`, {
      token: a.token,
      body: { customer: b.user.id },
    })
    expect(cudzy.status).toBeLessThan(500)
    let po = await payload.findByID({ collection: 'carts', id: koszyk.id, depth: 0, overrideAccess: true })
    expect(po.customer ?? null).toBeNull()

    await payload.update({
      collection: 'carts',
      id: koszyk.id,
      data: { customer: a.user.id },
      overrideAccess: false,
      user: a.user,
      context: { cartSecret: sekret },
    })
    po = await payload.findByID({ collection: 'carts', id: koszyk.id, depth: 0, overrideAccess: true })
    expect(po.customer).toBe(a.user.id)
  })
})

describe('role', () => {
  it('klient nie może nadać sobie roli admina', async () => {
    const odp = await rest('PATCH', `/users/${a.user.id}`, {
      token: a.token,
      body: { roles: ['admin'] },
    })
    expect(odp.status).toBeLessThan(500)
    const po = await payload.findByID({
      collection: 'users',
      id: a.user.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(po.roles).toEqual(['customer'])
  })

  it('rejestracja z rolą admin tworzy zwykłego klienta', async () => {
    const email = `rejestracja-${randomUUID().slice(0, 8)}@test.local`
    const odp = await rest('POST', '/users', {
      body: { email, password: `Haslo-${randomUUID()}`, roles: ['admin'] },
      naglowki: { 'x-forwarded-for': '10.2.0.1' },
    })
    expect(odp.status).toBe(201)
    const utworzony = await payload.find({
      collection: 'users',
      where: { email: { equals: email } },
      overrideAccess: true,
    })
    expect(utworzony.docs[0]?.roles).not.toContain('admin')
  })
})

describe('stara ścieżka płatności wtyczki', () => {
  it('endpointy /api/payments/* nie są zarejestrowane', async () => {
    const konfiguracja = await config
    const sciezki = (konfiguracja.endpoints ?? []).map((e) => e.path)
    expect(sciezki.some((s) => s.startsWith('/payments'))).toBe(false)
    expect(sciezki).toContain('/zamowienie')
    expect(sciezki).toContain('/platnosci/:dostawca/webhook')
    for (const s of [
      '/payments/stripe/initiate',
      '/payments/stripe/confirm-order',
      '/payments/stripe/webhooks',
    ]) {
      expect((await rest('POST', s, { body: {} })).status).toBe(404)
    }
  })
})
