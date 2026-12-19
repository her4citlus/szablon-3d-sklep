// @vitest-environment node
/**
 * Ograniczenie liczby prób: `/api/zamowienie`, logowanie, rejestracja, reset hasła — 429 po limicie.
 */
import { randomUUID } from 'crypto'
import type { PayloadRequest } from 'payload'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { LIMITY, sprawdzLimit, wyczyscLimity } from '@/lib/bezpieczenstwo/limitProb'
import { obsluzZamowienie } from '@/lib/zamowienie/endpoint'
import { rest } from '../../helpers/rest'
import { payloadTestowy } from '../../helpers/zamowienia'

beforeAll(async () => {
  await payloadTestowy()
})

beforeEach(() => {
  wyczyscLimity()
})

describe('limit prób', () => {
  it('licznik w oknie: po limicie odmawia, po upływie okna znowu pozwala', () => {
    const regula = { limit: 3, oknoMs: 1000 }
    const wyniki = [0, 1, 2, 3].map(() => sprawdzLimit('zamowienie', 'x', 0, regula).dozwolone)
    expect(wyniki).toEqual([true, true, true, false])
    expect(sprawdzLimit('zamowienie', 'x', 1001, regula).dozwolone).toBe(true)
    expect(sprawdzLimit('zamowienie', 'inny', 0, regula).dozwolone).toBe(true)
  })

  it('POST /api/zamowienie zwraca 429 z Retry-After po przekroczeniu limitu z jednego IP', async () => {
    const payload = await payloadTestowy()
    const zadanie = () =>
      ({
        payload,
        user: null,
        headers: new Headers({ 'x-forwarded-for': '203.0.113.7', 'Idempotency-Key': randomUUID() }),
        text: async () => '{}',
      }) as unknown as PayloadRequest
    const statusy: number[] = []
    for (let i = 0; i <= LIMITY.zamowienie.limit; i++)
      statusy.push((await obsluzZamowienie(zadanie())).status)
    expect(statusy.slice(0, LIMITY.zamowienie.limit).every((s) => s === 400)).toBe(true)
    const ostatnia = await obsluzZamowienie(zadanie())
    expect(ostatnia.status).toBe(429)
    expect(ostatnia.headers.get('Retry-After')).toMatch(/^\d+$/)
    expect(await ostatnia.json()).toMatchObject({ rodzaj: 'blad', status: 429 })
  })

  it('logowanie przez REST: 429 po limicie z jednego IP', async () => {
    const statusy: number[] = []
    for (let i = 0; i <= LIMITY.logowanie.limit; i++) {
      const odp = await rest('POST', '/users/login', {
        body: { email: `nikt-${i}@test.local`, password: 'zle-haslo' },
        naglowki: { 'x-forwarded-for': '203.0.113.8' },
      })
      statusy.push(odp.status)
    }
    expect(statusy.at(-1)).toBe(429)
    expect(statusy.slice(0, -1).every((s) => s === 401)).toBe(true)
  })

  it('rejestracja przez REST: 429 po limicie z jednego IP', async () => {
    let ostatni = 0
    for (let i = 0; i <= LIMITY.rejestracja.limit; i++) {
      const odp = await rest('POST', '/users', {
        body: {
          email: `limit-${randomUUID().slice(0, 8)}@test.local`,
          password: `Haslo-${randomUUID()}`,
        },
        naglowki: { 'x-forwarded-for': '203.0.113.9' },
      })
      ostatni = odp.status
    }
    expect(ostatni).toBe(429)
  })

  it('podrabianie X-Forwarded-For (losowe wpisy z lewej) nie omija limitu', async () => {
    let ostatni = 0
    for (let i = 0; i <= LIMITY.logowanie.limit; i++) {
      const odp = await rest('POST', '/users/login', {
        body: { email: `nikt-${i}@test.local`, password: 'zle-haslo' },
        naglowki: { 'x-forwarded-for': `198.51.100.${i}, 203.0.113.11` },
      })
      ostatni = odp.status
    }
    expect(ostatni).toBe(429)
  })

  it('reset hasła przez REST: 429 po limicie z jednego IP', async () => {
    let ostatni = 0
    for (let i = 0; i <= LIMITY.resetHasla.limit; i++) {
      const odp = await rest('POST', '/users/forgot-password', {
        body: { email: 'ktos@test.local' },
        naglowki: { 'x-forwarded-for': '203.0.113.10' },
      })
      ostatni = odp.status
    }
    expect(ostatni).toBe(429)
  })
})
