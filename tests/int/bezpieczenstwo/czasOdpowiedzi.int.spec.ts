// @vitest-environment node
/**
 * Wyliczanie kont po czasie odpowiedzi. Bez mierzenia czasu (testy byłyby niestabilne) — sprawdzamy,
 * że wyrównanie jest wywoływane wtedy, kiedy trzeba:
 * - logowanie na nieznany adres liczy atrapę pbkdf2 o parametrach Payload (Payload pomija wtedy hash);
 * - prośba o reset hasła, po której nie pójdzie e-mail (brak konta, prośba sprzed chwili), czeka
 *   tyle, ile ostatnio trwała prawdziwa wysyłka.
 */
import { randomUUID } from 'crypto'
import type { Payload } from 'payload'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { atrapaHasla } from '@/lib/bezpieczenstwo/atrapaHasla'
import { wyrownajCzasResetu, zapiszCzasWysylkiResetu } from '@/lib/bezpieczenstwo/czasResetu'
import { wyczyscLimity } from '@/lib/bezpieczenstwo/limitProb'
import { rest } from '../../helpers/rest'
import { payloadTestowy } from '../../helpers/zamowienia'

vi.mock('@/lib/bezpieczenstwo/atrapaHasla', async (oryginal) => {
  const modul = await oryginal<typeof import('@/lib/bezpieczenstwo/atrapaHasla')>()
  return { ...modul, atrapaHasla: vi.fn(modul.atrapaHasla) }
})
vi.mock('@/lib/bezpieczenstwo/czasResetu', async (oryginal) => {
  const modul = await oryginal<typeof import('@/lib/bezpieczenstwo/czasResetu')>()
  return {
    ...modul,
    wyrownajCzasResetu: vi.fn(async () => undefined),
    zapiszCzasWysylkiResetu: vi.fn(modul.zapiszCzasWysylkiResetu),
  }
})

let payload: Payload
let licznikIp = 0
const noweIp = () => `198.51.100.${++licznikIp}`

beforeAll(async () => {
  payload = await payloadTestowy()
})

beforeEach(() => {
  wyczyscLimity()
  vi.mocked(atrapaHasla).mockClear()
  vi.mocked(wyrownajCzasResetu).mockClear()
  vi.mocked(zapiszCzasWysylkiResetu).mockClear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

async function konto(): Promise<{ email: string; haslo: string }> {
  const email = `czas-${randomUUID().slice(0, 8)}@test.local`
  const haslo = `Haslo-${randomUUID()}`
  await payload.create({
    collection: 'users',
    data: { email, password: haslo, roles: ['customer'] },
    overrideAccess: true,
  })
  return { email, haslo }
}

describe('logowanie: atrapa pbkdf2 dla nieznanego adresu', () => {
  it('nieznany adres: 401 i atrapa z liczbą iteracji z konfiguracji Payload', async () => {
    const odp = await rest('POST', '/users/login', {
      body: { email: `nikt-${randomUUID().slice(0, 8)}@test.local`, password: 'Zle-haslo-123' },
      naglowki: { 'x-forwarded-for': noweIp() },
    })
    expect(odp.status).toBe(401)
    expect(atrapaHasla).toHaveBeenCalledTimes(1)
    expect(atrapaHasla).toHaveBeenCalledWith(
      'Zle-haslo-123',
      payload.config.auth.passwordHashIterations,
    )
  })

  it('istniejące konto (złe i dobre hasło): bez atrapy — Payload sam liczy pbkdf2', async () => {
    const { email, haslo } = await konto()
    const zle = await rest('POST', '/users/login', {
      body: { email: email.toUpperCase(), password: 'Zle-haslo-123' },
      naglowki: { 'x-forwarded-for': noweIp() },
    })
    expect(zle.status).toBe(401)
    const dobre = await rest('POST', '/users/login', {
      body: { email, password: haslo },
      naglowki: { 'x-forwarded-for': noweIp() },
    })
    expect(dobre.status).toBe(200)
    expect(atrapaHasla).not.toHaveBeenCalled()
  })

  it('atrapa liczy pbkdf2 (sha256, 32 bajty) — ten sam koszt co sprawdzenie hasła', async () => {
    const { atrapaHasla: prawdziwa } = await vi.importActual<
      typeof import('@/lib/bezpieczenstwo/atrapaHasla')
    >('@/lib/bezpieczenstwo/atrapaHasla')
    const crypto = await import('node:crypto')
    const pbkdf2 = vi.spyOn(crypto.default, 'pbkdf2')
    await prawdziwa('cokolwiek', 100_000)
    expect(pbkdf2).toHaveBeenCalledWith(
      'cokolwiek',
      expect.stringMatching(/^[0-9a-f]{64}$/),
      100_000,
      32,
      'sha256',
      expect.any(Function),
    )
  })
})

describe('reset hasła: wyrównanie czasu, gdy e-mail nie pójdzie', () => {
  const popros = (email: string) =>
    rest('POST', '/users/forgot-password', {
      body: { email },
      naglowki: { 'x-forwarded-for': noweIp() },
    })

  it('nieznany adres: 200 i czekanie jak przy wysyłce', async () => {
    const odp = await popros(`brak-${randomUUID().slice(0, 8)}@test.local`)
    expect(odp.status).toBe(200)
    expect(wyrownajCzasResetu).toHaveBeenCalledTimes(1)
    expect(zapiszCzasWysylkiResetu).not.toHaveBeenCalled()
  })

  it('istniejące konto: e-mail idzie, czas wysyłki zapisany, bez dodatkowego czekania', async () => {
    const { email } = await konto()
    const odp = await popros(email)
    expect(odp.status).toBe(200)
    expect(wyrownajCzasResetu).not.toHaveBeenCalled()
    expect(zapiszCzasWysylkiResetu).toHaveBeenCalledTimes(1)
  })

  it('druga prośba o to samo konto w odstępie Payload (bez e-maila) też czeka', async () => {
    const { email } = await konto()
    await popros(email)
    vi.mocked(wyrownajCzasResetu).mockClear()
    vi.mocked(zapiszCzasWysylkiResetu).mockClear()
    const druga = await popros(email)
    expect(druga.status).toBe(200)
    expect(wyrownajCzasResetu).toHaveBeenCalledTimes(1)
    expect(zapiszCzasWysylkiResetu).not.toHaveBeenCalled()
  })
})

describe('pomiar czasu wysyłki', () => {
  it('średnia krocząca z ograniczeniem od góry; bez pomiaru — wartość domyślna', async () => {
    const modul = await vi.importActual<typeof import('@/lib/bezpieczenstwo/czasResetu')>(
      '@/lib/bezpieczenstwo/czasResetu',
    )
    modul.wyzerujPomiarResetu()
    expect(modul.czasDoWyrownania()).toBe(modul.DOMYSLNY_CZAS_WYSYLKI_MS)
    modul.zapiszCzasWysylkiResetu(100)
    expect(modul.czasDoWyrownania()).toBe(100)
    modul.zapiszCzasWysylkiResetu(200)
    expect(modul.czasDoWyrownania()).toBeGreaterThan(100)
    expect(modul.czasDoWyrownania()).toBeLessThan(200)
    modul.zapiszCzasWysylkiResetu(10 * 60 * 1000)
    expect(modul.czasDoWyrownania()).toBeLessThanOrEqual(modul.MAKS_CZAS_WYROWNANIA_MS)
    modul.zapiszCzasWysylkiResetu(Number.NaN)
    expect(Number.isFinite(modul.czasDoWyrownania())).toBe(true)
  })
})
