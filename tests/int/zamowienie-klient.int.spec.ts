// @vitest-environment node
/**
 * Wywołanie `POST /api/zamowienie` z przeglądarki (src/lib/zamowienie/klient.ts): klucz idempotencji
 * także poza bezpiecznym kontekstem, limit czasu odpowiedzi i sprawdzanie kształtu odpowiedzi.
 * `fetch` i `crypto` są podmienione — bez serwera.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

import { nowyKluczIdempotencji, zaplacPonownie, zlozZamowienie } from '@/lib/zamowienie/klient'
import { WZOR_KLUCZA_IDEMPOTENCJI, type DaneZamowienia } from '@/lib/zamowienie/schemat'

const DANE = { email: 'klient@example.com' } as unknown as DaneZamowienia
const KLUCZ = 'k'.repeat(32)

const odpowiedzJson = (tresc: unknown, status = 200) =>
  new Response(JSON.stringify(tresc), { status, headers: { 'Content-Type': 'application/json' } })

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('nowyKluczIdempotencji', () => {
  it('w bezpiecznym kontekście daje klucz zgodny ze wzorem serwera', () => {
    expect(nowyKluczIdempotencji()).toMatch(WZOR_KLUCZA_IDEMPOTENCJI)
  })

  it('bez crypto.randomUUID (strona po http z adresu w sieci domowej) losuje z getRandomValues', () => {
    const prawdziwe = globalThis.crypto
    vi.stubGlobal('crypto', { getRandomValues: (t: Uint8Array) => prawdziwe.getRandomValues(t) })
    const klucze = new Set(Array.from({ length: 50 }, () => nowyKluczIdempotencji()))
    expect(klucze.size).toBe(50)
    for (const klucz of klucze) expect(klucz).toMatch(WZOR_KLUCZA_IDEMPOTENCJI)
  })

  it('każdy znak zapasowego klucza pochodzi z alfabetu [A-Za-z0-9_-], także dla skrajnych bajtów', () => {
    vi.stubGlobal('crypto', { getRandomValues: (t: Uint8Array) => t.fill(255) })
    expect(nowyKluczIdempotencji()).toMatch(WZOR_KLUCZA_IDEMPOTENCJI)
    vi.stubGlobal('crypto', { getRandomValues: (t: Uint8Array) => t.fill(0) })
    expect(nowyKluczIdempotencji()).toMatch(WZOR_KLUCZA_IDEMPOTENCJI)
  })
})

describe('zlozZamowienie', () => {
  it('przepuszcza poprawną odpowiedź z błędami pól', async () => {
    const tresc = { rodzaj: 'bledy', komunikat: 'Popraw pola.', bledy: { email: 'Zły e-mail.' } }
    vi.stubGlobal('fetch', vi.fn(async () => odpowiedzJson(tresc, 400)))
    expect(await zlozZamowienie(DANE, KLUCZ)).toEqual(tresc)
  })

  it.each([
    ['błędy pól bez `bledy`', { rodzaj: 'bledy', komunikat: 'x' }],
    ['błędy pól jako tablica', { rodzaj: 'bledy', komunikat: 'x', bledy: ['email'] }],
    ['błąd bez statusu', { rodzaj: 'blad', komunikat: 'x' }],
    ['przekierowanie bez adresu', { rodzaj: 'przekierowanie', zamowienie: {} }],
    ['instrukcja bez zamówienia', { rodzaj: 'instrukcja', instrukcja: {} }],
  ])('odpowiedź o złym kształcie (%s) zamienia na błąd ogólny', async (_opis, tresc) => {
    vi.stubGlobal('fetch', vi.fn(async () => odpowiedzJson(tresc, 400)))
    const wynik = await zlozZamowienie(DANE, KLUCZ)
    expect(wynik).toMatchObject({ rodzaj: 'blad', status: 400 })
  })

  it('wysyła klucz w nagłówku i z limitem czasu', async () => {
    const fetchMock = vi.fn(async (_adres: string, _init: RequestInit) =>
      odpowiedzJson({ rodzaj: 'blad', komunikat: 'x', status: 409 }, 409),
    )
    vi.stubGlobal('fetch', fetchMock)
    await zlozZamowienie(DANE, KLUCZ)
    const init = fetchMock.mock.calls[0][1]
    expect(new Headers(init.headers).get('Idempotency-Key')).toBe(KLUCZ)
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it('brak odpowiedzi w limicie czasu daje status 0, więc klucz zostaje do ponowienia', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_adres: string, init: RequestInit) =>
          new Promise<Response>((_ok, odrzuc) => {
            init.signal?.addEventListener('abort', () => odrzuc(init.signal?.reason))
          }),
      ),
    )
    const wynik = await zlozZamowienie(DANE, KLUCZ, { czasMs: 20 })
    expect(wynik).toMatchObject({ rodzaj: 'blad', status: 0 })
    if (wynik.rodzaj === 'blad') expect(wynik.komunikat).toMatch(/nie odpowiedział/)
  })

  it('zerwane połączenie daje status 0', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))))
    expect(await zlozZamowienie(DANE, KLUCZ)).toMatchObject({ rodzaj: 'blad', status: 0 })
  })
})

describe('zaplacPonownie', () => {
  const ZAMOWIENIE = { id: 5, numer: 'W-2026-0005', token: 't', adresPotwierdzenia: '/zamowienie/5?token=t' }

  it('wysyła sam token na /api/zamowienie/<id>/platnosc i oddaje przekierowanie', async () => {
    const tresc = { rodzaj: 'przekierowanie', zamowienie: ZAMOWIENIE, adres: 'https://operator.example/s/1' }
    const fetchMock = vi.fn(async () => odpowiedzJson(tresc))
    vi.stubGlobal('fetch', fetchMock)
    expect(await zaplacPonownie(5, 'tok-en')).toEqual(tresc)
    const [adres, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(adres).toBe('/api/zamowienie/5/platnosc')
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toEqual({ token: 'tok-en' })
  })

  it('bez tokenu wysyła puste ciało (zalogowany właściciel)', async () => {
    const fetchMock = vi.fn(async () => odpowiedzJson({ rodzaj: 'blad', komunikat: 'x', status: 404 }, 404))
    vi.stubGlobal('fetch', fetchMock)
    await zaplacPonownie('5', null)
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toEqual({})
  })

  it('przepuszcza błąd serwera z komunikatem; „instrukcja” i obcy kształt to błąd', async () => {
    const blad = { rodzaj: 'blad', komunikat: 'To zamówienie nie czeka już na płatność.', status: 409 }
    vi.stubGlobal('fetch', vi.fn(async () => odpowiedzJson(blad, 409)))
    expect(await zaplacPonownie(5, 't')).toEqual(blad)

    const instrukcja = { rodzaj: 'instrukcja', zamowienie: ZAMOWIENIE, instrukcja: {} }
    vi.stubGlobal('fetch', vi.fn(async () => odpowiedzJson(instrukcja)))
    expect(await zaplacPonownie(5, 't')).toMatchObject({ rodzaj: 'blad', status: 200 })

    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>', { status: 502 })))
    expect(await zaplacPonownie(5, 't')).toMatchObject({ rodzaj: 'blad', status: 502 })
  })

  it('zerwane połączenie daje status 0', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))))
    expect(await zaplacPonownie(5, 't')).toMatchObject({ rodzaj: 'blad', status: 0 })
  })
})
