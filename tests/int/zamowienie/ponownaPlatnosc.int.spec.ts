// @vitest-environment node
/**
 * `POST /api/zamowienie/:id/platnosc` — „Zapłać teraz” dla zamówienia czekającego na płatność online.
 * Dostęp jak przy stronie potwierdzenia (token albo właściciel; ta sama odpowiedź dla „nie ma”
 * i „brak dostępu”), tylko stan `oczekuje-na-platnosc` i dostawca online, limit prób, kwota
 * i adres wyłącznie z zapisanej transakcji. Bez nowego zamówienia i bez drugiej sesji płatności.
 */
import { randomUUID } from 'crypto'
import type { Payload } from 'payload'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { wyczyscLimity } from '@/lib/bezpieczenstwo/limitProb'
import { podpisaneZdarzenieTestowe, NAGLOWEK_PODPISU_TESTOWEGO } from '@/platnosci/testowy'
import { obsluzWebhook } from '@/platnosci/webhook'
import type { Order, Transaction } from '@/payload-types'
import { rest, zalogujRest } from '../../helpers/rest'
import { payloadTestowy, zamowienieGoscia } from '../../helpers/zamowienia'

let payload: Payload

const losoweIp = (): string =>
  `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.7`

const zaplacPonownie = (
  id: number | string,
  body: unknown,
  opcje: { token?: string; ip?: string } = {},
) =>
  rest('POST', `/zamowienie/${id}/platnosc`, {
    body,
    token: opcje.token,
    naglowki: { 'x-forwarded-for': opcje.ip ?? losoweIp() },
  })

async function transakcje(zamowienie: Order): Promise<Transaction[]> {
  const wynik = await payload.find({
    collection: 'transactions',
    where: { order: { equals: zamowienie.id } },
    depth: 0,
    overrideAccess: true,
  })
  return wynik.docs
}

const zamowienieTestowe = () => zamowienieGoscia(payload, { platnosc: { dostawca: 'testowy' } })

async function webhookTestowy(transakcja: Transaction, typ: 'platnosc.oplacona' | 'platnosc.nieudana') {
  const { cialo, naglowek } = podpisaneZdarzenieTestowe({
    typ,
    idPlatnosci: transakcja.idPlatnosci!,
    kwotaGrosze: transakcja.amount ?? 0,
    waluta: transakcja.currency ?? 'PLN',
  })
  return obsluzWebhook(payload, 'testowy', cialo, new Headers({ [NAGLOWEK_PODPISU_TESTOWEGO]: naglowek }))
}

beforeAll(async () => {
  payload = await payloadTestowy()
})

beforeEach(() => {
  wyczyscLimity()
})

describe('ponowna płatność — dostęp', () => {
  it('gość z tokenem dostaje adres tej samej sesji płatności; nie powstaje nic nowego', async () => {
    const z = await zamowienieTestowe()
    const [transakcja] = await transakcje(z)
    const zamowienPrzed = await payload.count({ collection: 'orders', overrideAccess: true })

    const odp = await zaplacPonownie(z.id, { token: z.accessToken })

    expect(odp.status).toBe(200)
    expect(odp.naglowki.get('cache-control')).toBe('no-store')
    expect(odp.json).toMatchObject({
      rodzaj: 'przekierowanie',
      adres: transakcja.adresPlatnosci,
      zamowienie: { id: z.id, numer: z.numer },
    })
    expect(await transakcje(z)).toHaveLength(1)
    expect((await payload.count({ collection: 'orders', overrideAccess: true })).totalDocs).toBe(
      zamowienPrzed.totalDocs,
    )
  })

  it('bez tokenu, ze złym tokenem, z tokenem innego zamówienia i dla nieistniejącego id — ta sama odpowiedź 404', async () => {
    const z = await zamowienieTestowe()
    const inne = await zamowienieTestowe()
    const odpowiedzi = await Promise.all([
      zaplacPonownie(z.id, {}),
      zaplacPonownie(z.id, { token: randomUUID() }),
      zaplacPonownie(z.id, { token: inne.accessToken }),
      zaplacPonownie(z.id, { token: [z.accessToken] }),
      zaplacPonownie(999_999_999, { token: z.accessToken }),
      zaplacPonownie('abc;drop', { token: z.accessToken }),
    ])
    for (const odp of odpowiedzi) {
      expect(odp.status).toBe(404)
      expect(odp.json).toEqual(odpowiedzi[0].json)
    }
    expect(JSON.stringify(odpowiedzi[0].json)).not.toContain(z.numer ?? '-')
  })

  it('zalogowany właściciel bez tokenu: 200; inny klient: 404', async () => {
    const haslo = `Haslo-${randomUUID()}`
    const wlasciciel = await payload.create({
      collection: 'users',
      data: { email: `wl-${randomUUID().slice(0, 8)}@test.local`, password: haslo, roles: ['customer'] },
      overrideAccess: true,
    })
    const obcy = await payload.create({
      collection: 'users',
      data: { email: `ob-${randomUUID().slice(0, 8)}@test.local`, password: haslo, roles: ['customer'] },
      overrideAccess: true,
    })
    const z = await zamowienieTestowe()
    await payload.update({
      collection: 'orders',
      id: z.id,
      data: { customer: wlasciciel.id },
      overrideAccess: true,
    })
    const tokenWlasciciela = await zalogujRest(wlasciciel.email, haslo, losoweIp())
    const tokenObcego = await zalogujRest(obcy.email, haslo, losoweIp())

    expect((await zaplacPonownie(z.id, {}, { token: tokenWlasciciela })).status).toBe(200)
    expect((await zaplacPonownie(z.id, {}, { token: tokenObcego })).status).toBe(404)
  })
})

describe('ponowna płatność — stany i dostawca', () => {
  it('opłacone i anulowane zamówienie: 409, bez adresu płatności', async () => {
    const oplacone = await zamowienieTestowe()
    await webhookTestowy((await transakcje(oplacone))[0], 'platnosc.oplacona')
    const anulowane = await zamowienieTestowe()
    await webhookTestowy((await transakcje(anulowane))[0], 'platnosc.nieudana')

    for (const z of [oplacone, anulowane]) {
      const odp = await zaplacPonownie(z.id, { token: z.accessToken })
      expect(odp.status).toBe(409)
      expect(odp.json).toMatchObject({ rodzaj: 'blad' })
      expect(odp.json).not.toHaveProperty('adres')
    }
  })

  it('zamówienie przelewem: 409 (dane do wpłaty są na stronie zamówienia)', async () => {
    const z = await zamowienieGoscia(payload)
    const odp = await zaplacPonownie(z.id, { token: z.accessToken })
    expect(odp.status).toBe(409)
    expect(String(odp.json.komunikat)).toMatch(/przelew/i)
  })

  it('transakcja bez zapisanego adresu płatności: 409 z prośbą o kontakt, bez nowej sesji', async () => {
    const z = await zamowienieTestowe()
    const [transakcja] = await transakcje(z)
    await payload.update({
      collection: 'transactions',
      id: transakcja.id,
      data: { adresPlatnosci: null },
      overrideAccess: true,
    })
    const odp = await zaplacPonownie(z.id, { token: z.accessToken })
    expect(odp.status).toBe(409)
    expect(String(odp.json.komunikat)).toMatch(/napisz do nas/i)
    expect(await transakcje(z)).toHaveLength(1)
  })
})

describe('ponowna płatność — kwota i adres tylko z bazy', () => {
  it('kwota, waluta i adres podane w żądaniu niczego nie zmieniają', async () => {
    const z = await zamowienieTestowe()
    const [transakcja] = await transakcje(z)
    const odp = await zaplacPonownie(z.id, {
      token: z.accessToken,
      kwota: 1,
      amount: 1,
      waluta: 'EUR',
      adres: 'https://zly.example/zaplac',
      dostawca: 'stripe',
    })
    expect(odp.status).toBe(200)
    expect(odp.json.adres).toBe(transakcja.adresPlatnosci)
    const [po] = await transakcje(z)
    expect(po).toMatchObject({ amount: transakcja.amount, currency: transakcja.currency, status: 'pending' })
    const zamowienie = await payload.findByID({ collection: 'orders', id: z.id, depth: 0 })
    expect(zamowienie.amount).toBe(z.amount)
  })

  it('transakcja z kwotą inną niż zamówienie: 409, klient nie trafia do bramki', async () => {
    const z = await zamowienieTestowe()
    const [transakcja] = await transakcje(z)
    await payload.update({
      collection: 'transactions',
      id: transakcja.id,
      data: { amount: 1 },
      overrideAccess: true,
    })
    const odp = await zaplacPonownie(z.id, { token: z.accessToken })
    expect(odp.status).toBe(409)
    expect(odp.json).not.toHaveProperty('adres')
  })
})

describe('ponowna płatność — limit prób', () => {
  it('po 10 próbach z jednego adresu: 429 z Retry-After', async () => {
    const z = await zamowienieTestowe()
    const ip = losoweIp()
    for (let i = 0; i < 10; i += 1) {
      expect((await zaplacPonownie(z.id, { token: z.accessToken }, { ip })).status).toBe(200)
    }
    const odp = await zaplacPonownie(z.id, { token: z.accessToken }, { ip })
    expect(odp.status).toBe(429)
    expect(Number(odp.naglowki.get('retry-after'))).toBeGreaterThan(0)
  })

  it('limit ponownej płatności nie zjada limitu składania zamówień (osobny licznik)', async () => {
    const z = await zamowienieTestowe()
    const ip = losoweIp()
    for (let i = 0; i < 11; i += 1) await zaplacPonownie(z.id, { token: z.accessToken }, { ip })
    const zamowienie = await rest('POST', '/zamowienie', {
      body: {},
      naglowki: { 'x-forwarded-for': ip },
    })
    expect(zamowienie.status).not.toBe(429)
  })

  it('nieudane próby zgadywania tokenu też się liczą', async () => {
    const z = await zamowienieTestowe()
    const ip = losoweIp()
    for (let i = 0; i < 10; i += 1) {
      expect((await zaplacPonownie(z.id, { token: randomUUID() }, { ip })).status).toBe(404)
    }
    expect((await zaplacPonownie(z.id, { token: z.accessToken }, { ip })).status).toBe(429)
  })
})

describe('ponowna płatność — przerwij, zapłać teraz, opłacone', () => {
  it('po przerwaniu klient płaci tą samą sesją; webhook opłaca zamówienie raz, jedna transakcja „succeeded”', async () => {
    const z = await zamowienieTestowe()
    // „Przerwij”: klient wraca ze strony operatora bez płacenia — stan się nie zmienia.
    const odp = await zaplacPonownie(z.id, { token: z.accessToken })
    expect(odp.status).toBe(200)
    const [transakcja] = await transakcje(z)
    expect(odp.json.adres).toContain(encodeURIComponent(transakcja.idPlatnosci!))

    expect((await webhookTestowy(transakcja, 'platnosc.oplacona')).status).toBe(200)

    const po = await payload.findByID({ collection: 'orders', id: z.id, depth: 0 })
    expect(po.status).toBe('oplacone')
    const lista = await transakcje(z)
    expect(lista).toHaveLength(1)
    expect(lista[0].status).toBe('succeeded')
    expect((await zaplacPonownie(z.id, { token: z.accessToken })).status).toBe(409)
  })
})
