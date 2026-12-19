// @vitest-environment node
/**
 * Pasek w panelu, gdy sklep działa za proxy (żądanie z `X-Forwarded-For`), a `ZAUFANE_PROXY` nie jest
 * ustawione: limity prób liczą wtedy wszystkich klientów jako jeden adres.
 */
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { NAGLOWEK_ADRESU_POLACZENIA } from '@/lib/bezpieczenstwo/limitProb'
import type { User } from '@/payload-types'

let naglowkiZadania = new Headers()
vi.mock('next/headers', () => ({
  headers: async () => naglowkiZadania,
}))

const { OstrzezenieProxy, czyOstrzecOProxy } =
  await import('@/panel/bezpieczenstwo/OstrzezenieProxy')

const administrator = { id: 1, roles: ['admin'] } as unknown as User
const klient = { id: 2, roles: ['customer'] } as unknown as User
/** Proxy (np. Caddy w kontenerze 172.18.0.2) dopisało adres klienta do X-Forwarded-For. */
const zaProxy = () =>
  new Headers({ 'x-forwarded-for': '203.0.113.5', [NAGLOWEK_ADRESU_POLACZENIA]: '172.18.0.2' })
/**
 * Bez proxy: Next sam dopisuje X-Forwarded-For z adresem gniazda (base-server.js, `??=`), więc
 * nagłówek ma ten sam adres co połączenie.
 */
const bezProxy = (adres = '127.0.0.1', zNastepnego = adres) =>
  new Headers({ 'x-forwarded-for': zNastepnego, [NAGLOWEK_ADRESU_POLACZENIA]: adres })

afterEach(() => {
  vi.unstubAllEnvs()
  naglowkiZadania = new Headers()
})

describe('czyOstrzecOProxy', () => {
  it('X-Forwarded-For z innym adresem niż połączenie i brak ZAUFANE_PROXY (albo 0): ostrzegaj', () => {
    expect(czyOstrzecOProxy(zaProxy(), {})).toBe(true)
    expect(czyOstrzecOProxy(zaProxy(), { ZAUFANE_PROXY: '' })).toBe(true)
    expect(czyOstrzecOProxy(zaProxy(), { ZAUFANE_PROXY: '0' })).toBe(true)
  })

  it('ZAUFANE_PROXY ustawione: bez ostrzeżenia', () => {
    expect(czyOstrzecOProxy(zaProxy(), { ZAUFANE_PROXY: '1' })).toBe(false)
    expect(czyOstrzecOProxy(zaProxy(), { ZAUFANE_PROXY: '2' })).toBe(false)
  })

  it('bez X-Forwarded-For: bez ostrzeżenia', () => {
    expect(czyOstrzecOProxy(new Headers(), {})).toBe(false)
    expect(czyOstrzecOProxy(new Headers({ 'x-forwarded-for': '  ' }), {})).toBe(false)
  })

  it('lokalnie bez proxy (X-Forwarded-For dopisany przez Next = adres połączenia): bez ostrzeżenia', () => {
    expect(czyOstrzecOProxy(bezProxy('127.0.0.1'), {})).toBe(false)
    expect(czyOstrzecOProxy(bezProxy('::1'), {})).toBe(false)
    // Gniazdo IPv6 podaje IPv4 w zapisie zmapowanym; ten sam adres w obu zapisach.
    expect(czyOstrzecOProxy(bezProxy('::ffff:127.0.0.1', '127.0.0.1'), {})).toBe(false)
    expect(czyOstrzecOProxy(bezProxy('203.0.113.9'), {})).toBe(false)
  })

  it('kilka wpisów albo inny adres niż połączenie: nagłówek dopisał ktoś przed sklepem', () => {
    expect(czyOstrzecOProxy(bezProxy('127.0.0.1', '203.0.113.5, 127.0.0.1'), {})).toBe(true)
    expect(czyOstrzecOProxy(bezProxy('::1', '2001:db8::5'), {})).toBe(true)
  })

  it('X-Forwarded-For bez znanego adresu połączenia (np. serverless): ostrzegaj', () => {
    expect(czyOstrzecOProxy(new Headers({ 'x-forwarded-for': '203.0.113.5' }), {})).toBe(true)
  })
})

describe('OstrzezenieProxy', () => {
  const html = async (user: User | null) => {
    const element = await OstrzezenieProxy({ user })
    return element ? renderToStaticMarkup(element) : ''
  }

  it('administrator za proxy bez ZAUFANE_PROXY widzi pasek ze skutkiem', async () => {
    vi.stubEnv('ZAUFANE_PROXY', '')
    naglowkiZadania = zaProxy()
    const tekst = await html(administrator)
    expect(tekst).toContain('role="status"')
    expect(tekst).toContain('ZAUFANE_PROXY')
    expect(tekst).toContain(
      'limity prób liczą wszystkich klientów jako jeden adres; 10 błędnych logowań zablokuje logowanie wszystkim, także Tobie',
    )
  })

  it('klient ani niezalogowany nie widzą paska', async () => {
    vi.stubEnv('ZAUFANE_PROXY', '')
    naglowkiZadania = zaProxy()
    expect(await html(klient)).toBe('')
    expect(await html(null)).toBe('')
  })

  it('sklep lokalnie bez proxy: brak paska', async () => {
    vi.stubEnv('ZAUFANE_PROXY', '')
    naglowkiZadania = bezProxy('::1')
    expect(await html(administrator)).toBe('')
  })

  it('ZAUFANE_PROXY=1: brak paska', async () => {
    vi.stubEnv('ZAUFANE_PROXY', '1')
    naglowkiZadania = zaProxy()
    expect(await html(administrator)).toBe('')
  })
})
