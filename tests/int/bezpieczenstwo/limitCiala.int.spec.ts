// @vitest-environment node
/**
 * Limit rozmiaru ciała żądań w proxy (`src/proxy.ts`) dla całego `/api/*`: Payload wczytuje i parsuje
 * ciało każdego wbudowanego POST/PATCH (JSON albo multipart) jeszcze przed kontrolą dostępu.
 */
import { randomUUID } from 'crypto'
import { NextRequest } from 'next/server'
import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import {
  MAKS_CIALO_JSON,
  MAKS_CIALO_PLATNOSCI,
  MAKS_CIALO_SESJI,
  limitCiala,
  sesjaZPodpisem,
} from '@/lib/bezpieczenstwo/limitCiala'
import * as analizaNext from 'next/dist/build/analysis/get-page-static-info'
import { getMiddlewareRouteMatcher } from 'next/dist/shared/lib/router/utils/middleware-route-matcher'
import { MAKS_ROZMIAR_WEBHOOKA } from '@/platnosci/webhook'
import { config as konfiguracjaProxy, proxy } from '@/proxy'
import { payloadTestowy } from '../../helpers/zamowienia'

let payload: Payload
let tokenSesji = ''

const ADRES = 'http://localhost:3210'
const MULTIPART = 'multipart/form-data; boundary=----granica'
const JSON_TYP = 'application/json'

beforeAll(async () => {
  payload = await payloadTestowy()
  const email = `limit-ciala-${randomUUID().slice(0, 8)}@test.local`
  const haslo = `Admin-${randomUUID()}`
  await payload.create({
    collection: 'users',
    data: { email, password: haslo, roles: ['admin'] },
    overrideAccess: true,
  })
  const wynik = await payload.login({ collection: 'users', data: { email, password: haslo } })
  tokenSesji = wynik.token ?? ''
})

function zadanie(
  sciezka: string,
  opcje: { dlugosc?: number; typ?: string; metoda?: string; naglowki?: Record<string, string> },
): NextRequest {
  const naglowki: Record<string, string> = { ...(opcje.naglowki ?? {}) }
  if (opcje.dlugosc !== undefined) naglowki['content-length'] = String(opcje.dlugosc)
  if (opcje.typ) naglowki['content-type'] = opcje.typ
  return new NextRequest(`${ADRES}${sciezka}`, {
    method: opcje.metoda ?? 'POST',
    headers: naglowki,
  })
}

const przepuszczone = (odp: Response) => odp.headers.get('x-middleware-next') === '1'

describe('proxy: zakres ścieżek', () => {
  it('matcher obejmuje całe /api/* (szczegóły niżej, w „matcher proxy”)', () => {
    expect(konfiguracjaProxy.matcher.map((m) => m.source)).toContain('/api/:path*')
  })

  it.each([
    '/api/products',
    '/api/orders',
    '/api/addresses',
    '/api/pages/5',
    '/api/globals/ustawienia',
  ])('niezalogowany JSON ponad 64 KB na %s: 413', (sciezka) => {
    const odp = proxy(zadanie(sciezka, { dlugosc: MAKS_CIALO_JSON + 1, typ: JSON_TYP }))
    expect(odp.status).toBe(413)
  })

  it('JSON do 64 KB przechodzi', () => {
    expect(
      przepuszczone(proxy(zadanie('/api/products', { dlugosc: MAKS_CIALO_JSON, typ: JSON_TYP }))),
    ).toBe(true)
  })

  it('JSON (nie multipart) na trasę plików /api/media też ma limit 64 KB', () => {
    expect(
      proxy(zadanie('/api/media', { dlugosc: MAKS_CIALO_JSON + 1, typ: JSON_TYP })).status,
    ).toBe(413)
  })

  it('przesył bez Content-Length (Transfer-Encoding): 411 na dowolnej trasie /api', () => {
    const odp = proxy(zadanie('/api/products', { naglowki: { 'transfer-encoding': 'chunked' } }))
    expect(odp.status).toBe(411)
  })

  it('GET bez ograniczeń', () => {
    expect(
      przepuszczone(
        proxy(zadanie('/api/products', { metoda: 'GET', dlugosc: 10 * MAKS_CIALO_JSON })),
      ),
    ).toBe(true)
  })
})

describe('proxy: webhooki płatności', () => {
  it('limit /api/platnosci/ równy limitowi webhooka (1 MB), nie mniejszy', () => {
    expect(MAKS_CIALO_PLATNOSCI).toBe(MAKS_ROZMIAR_WEBHOOKA)
    expect(MAKS_CIALO_PLATNOSCI).toBeGreaterThanOrEqual(1024 * 1024)
  })

  it('webhook 512 KB przechodzi, ponad limit: 413', () => {
    const sciezka = '/api/platnosci/payu/webhook'
    expect(przepuszczone(proxy(zadanie(sciezka, { dlugosc: 512 * 1024, typ: JSON_TYP })))).toBe(
      true,
    )
    expect(
      proxy(zadanie(sciezka, { dlugosc: MAKS_CIALO_PLATNOSCI + 1, typ: JSON_TYP })).status,
    ).toBe(413)
  })
})

describe('proxy: sesja panelu i pliki', () => {
  const ciasteczko = () => ({ cookie: `payload-token=${tokenSesji}` })

  it('token z logowania Payload ma poprawny podpis; podrobiony i pusty nie', () => {
    expect(tokenSesji).not.toBe('')
    expect(sesjaZPodpisem(tokenSesji)).toBe(true)
    const [naglowek, tresc] = tokenSesji.split('.')
    expect(sesjaZPodpisem(`${naglowek}.${tresc}.podrobiony`)).toBe(false)
    expect(sesjaZPodpisem('')).toBe(false)
    expect(sesjaZPodpisem('a.b')).toBe(false)
  })

  it('token po terminie ważności jest odrzucany', () => {
    expect(sesjaZPodpisem(tokenSesji, Date.now() + 15 * 24 * 60 * 60 * 1000)).toBe(false)
  })

  it('zapis panelu (multipart z _payload, 1,5 MB) z ważną sesją przechodzi', () => {
    const odp = proxy(
      zadanie('/api/products/3', {
        metoda: 'PATCH',
        dlugosc: 1.5 * 1024 * 1024,
        typ: MULTIPART,
        naglowki: ciasteczko(),
      }),
    )
    expect(przepuszczone(odp)).toBe(true)
  })

  it('„przywróć opublikowaną” (JSON całego dokumentu, 1 MB) z ważną sesją przechodzi', () => {
    const odp = proxy(
      zadanie('/api/pages/3', {
        metoda: 'PATCH',
        dlugosc: 1024 * 1024,
        typ: JSON_TYP,
        naglowki: ciasteczko(),
      }),
    )
    expect(przepuszczone(odp)).toBe(true)
  })

  it('sesja też przez nagłówek Authorization: JWT', () => {
    const odp = proxy(
      zadanie('/api/products', {
        dlugosc: 1024 * 1024,
        typ: JSON_TYP,
        naglowki: { authorization: `JWT ${tokenSesji}` },
      }),
    )
    expect(przepuszczone(odp)).toBe(true)
  })

  it('z ważną sesją ponad limit panelu: 413', () => {
    const odp = proxy(
      zadanie('/api/products', {
        dlugosc: MAKS_CIALO_SESJI + 1,
        typ: MULTIPART,
        naglowki: ciasteczko(),
      }),
    )
    expect(odp.status).toBe(413)
  })

  it('podrobione ciasteczko sesji nie podnosi limitu', () => {
    const odp = proxy(
      zadanie('/api/products', {
        dlugosc: MAKS_CIALO_JSON + 1,
        typ: JSON_TYP,
        naglowki: { cookie: 'payload-token=aaa.bbb.ccc' },
      }),
    )
    expect(odp.status).toBe(413)
  })

  it('niezalogowany multipart na zwykłą kolekcję: 64 KB', () => {
    expect(
      proxy(zadanie('/api/products', { dlugosc: MAKS_CIALO_JSON + 1, typ: MULTIPART })).status,
    ).toBe(413)
  })

  // Przesyłanie plików (multipart pisany małymi literami) na /api/media i /api/modele3d w ogóle nie
  // trafia do proxy (matcher niżej); chroni je bramka w route.ts i limity `upload`
  // (tests/int/bezpieczenstwo/przesylanie.int.spec.ts). Do proxy dochodzi tam tylko multipart
  // pisany inaczej („Multipart/…”), którego Payload nie parsuje — dostaje zwykły próg.
  it.each(['/api/media', '/api/media/7', '/api/modele3d', '/api/modele3d/2'])(
    'multipart na %s, który dotarł do proxy: zwykły próg (sesja 2 MB, bez sesji 64 KB)',
    (sciezka) => {
      for (const typTresci of [MULTIPART, 'Multipart/Form-Data; boundary=x']) {
        expect(limitCiala({ sciezka, typTresci, zalogowany: true })).toBe(MAKS_CIALO_SESJI)
        expect(limitCiala({ sciezka, typTresci, zalogowany: false })).toBe(MAKS_CIALO_JSON)
      }
    },
  )

  it('„Multipart/Form-Data” bez sesji na /api/media ponad 64 KB: 413', () => {
    const odp = proxy(
      zadanie('/api/media', {
        dlugosc: MAKS_CIALO_JSON + 1,
        typ: 'Multipart/Form-Data; boundary=x',
      }),
    )
    expect(odp.status).toBe(413)
  })

  it('ścieżka podobna do trasy plików nie dostaje wyjątku', () => {
    expect(
      limitCiala({ sciezka: '/api/media-podrobione', typTresci: MULTIPART, zalogowany: true }),
    ).toBe(MAKS_CIALO_SESJI)
    expect(
      limitCiala({ sciezka: '/api/media-podrobione', typTresci: MULTIPART, zalogowany: false }),
    ).toBe(MAKS_CIALO_JSON)
  })
})

describe('matcher proxy (jak liczy go Next)', () => {
  // Next kopiuje ciało każdego żądania objętego proxy do pamięci i ucina je po
  // `proxyClientMaxBodySize` — przesyłanie modeli 3D (do 30 MB) nie może przez proxy przechodzić.
  // Funkcja jest w JS Next, ale nie w jego typach — to ta sama, której Next używa przy budowie.
  const { getMiddlewareMatchers } = analizaNext as unknown as {
    getMiddlewareMatchers: (
      matcher: unknown,
      konfiguracja: unknown,
    ) => Parameters<typeof getMiddlewareRouteMatcher>[0]
  }
  const pasuje = (sciezka: string, typ?: string): boolean => {
    const matchery = getMiddlewareMatchers(konfiguracjaProxy.matcher, {})
    const dopasuj = getMiddlewareRouteMatcher(matchery)
    return dopasuj(sciezka, { headers: typ ? { 'content-type': typ } : {} } as never, {})
  }

  it('JSON i żądania bez typu: każda ścieżka /api', () => {
    for (const sciezka of ['/api/products', '/api/media', '/api/modele3d/2', '/api/users/login']) {
      expect(pasuje(sciezka, JSON_TYP)).toBe(true)
      expect(pasuje(sciezka)).toBe(true)
    }
  })

  it('multipart: każda kolekcja oprócz tras plików', () => {
    expect(pasuje('/api/products/3', MULTIPART)).toBe(true)
    expect(pasuje('/api/globals/ustawienia-sklepu', MULTIPART)).toBe(true)
    expect(pasuje('/api/media-podrobione', MULTIPART)).toBe(true)
    expect(pasuje('/api/media', MULTIPART)).toBe(false)
    expect(pasuje('/api/media/7', MULTIPART)).toBe(false)
    expect(pasuje('/api/modele3d', MULTIPART)).toBe(false)
    expect(pasuje('/api/modele3d/2', MULTIPART)).toBe(false)
  })

  it('typ multipart pisany wielkimi literami nie omija proxy', () => {
    expect(pasuje('/api/media', 'Multipart/Form-Data; boundary=x')).toBe(true)
  })

  it('poza /api proxy nie działa', () => {
    expect(pasuje('/sklep', JSON_TYP)).toBe(false)
  })

  it('Next buforuje w proxy co najmniej tyle, ile proxy przepuszcza (bez ucinania)', async () => {
    const { default: konfiguracjaNext } = await import('../../../next.config')
    const bufor = Number(konfiguracjaNext.experimental?.proxyClientMaxBodySize)
    expect(bufor).toBeGreaterThanOrEqual(MAKS_CIALO_SESJI)
    expect(bufor).toBeGreaterThanOrEqual(MAKS_CIALO_PLATNOSCI)
  })
})
