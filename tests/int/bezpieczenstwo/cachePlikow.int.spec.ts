// @vitest-environment node
/**
 * Pamięć podręczna plików z Payloadu (szybkość działania):
 * - zdjęcia i modele 3D mają `Cache-Control: public, max-age=…` (bez tego GLB do 30 MB szedł przy
 *   każdej wizycie);
 * - publiczny cache dostają TYLKO kolekcje z odczytem dla gościa — plik wymagający logowania nie
 *   może trafić do pamięci pośredników;
 * - odpowiedź 416 (zły zakres) nie jest oznaczana do zapamiętania;
 * - Next trzyma zoptymalizowane zdjęcia co najmniej dobę.
 */
import type { CollectionConfig, Payload, PayloadRequest } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { REST_GET } from '@payloadcms/next/routes'

import config from '@/payload.config'
import {
  CACHE_MINIATUR_S,
  CACHE_PLIKU_PUBLICZNEGO,
  naglowkiPlikuPublicznego,
} from '@/lib/bezpieczenstwo/pliki'
import konfiguracjaNext from '../../../next.config'
import { payloadTestowy } from '../../helpers/zamowienia'

const ADRES = 'http://localhost:3210'
let payload: Payload

beforeAll(async () => {
  payload = await payloadTestowy()
})

function pobierzPlik(kolekcja: string, plik: string, naglowki: Record<string, string> = {}) {
  const zadanie = new Request(new URL(`/api/${kolekcja}/file/${encodeURIComponent(plik)}`, ADRES), {
    headers: new Headers(naglowki),
  })
  return REST_GET(config)(zadanie, {
    params: Promise.resolve({ slug: [kolekcja, 'file', plik] }),
  })
}

describe('Cache-Control plików', () => {
  it('naglowkiPlikuPublicznego: 200/206 dostają cache, 416 nie', () => {
    const zwykly = naglowkiPlikuPublicznego({
      headers: new Headers({ 'Content-Type': 'image/jpeg' }),
    })
    expect(zwykly.get('Cache-Control')).toBe(CACHE_PLIKU_PUBLICZNEGO)
    expect(zwykly.get('Content-Type')).toBe('image/jpeg')
    const czesc = naglowkiPlikuPublicznego({
      headers: new Headers({ 'Content-Range': 'bytes 0-9/100' }),
    })
    expect(czesc.get('Cache-Control')).toBe(CACHE_PLIKU_PUBLICZNEGO)
    const zlyZakres = naglowkiPlikuPublicznego({
      headers: new Headers({ 'Content-Range': 'bytes */100' }),
    })
    expect(zlyZakres.get('Cache-Control')).toBeNull()
    expect(CACHE_PLIKU_PUBLICZNEGO).toMatch(/^public, max-age=\d+/)
    expect(CACHE_PLIKU_PUBLICZNEGO).not.toContain('immutable')
  })

  it.each(['media', 'modele3d'])('%s: plik z bazy ma publiczny Cache-Control', async (kolekcja) => {
    const { docs } = await payload.find({
      collection: kolekcja as 'media' | 'modele3d',
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    const plik = docs[0]?.filename
    expect(plik, `brak pliku w kolekcji ${kolekcja} (pnpm seed)`).toBeTruthy()
    const odp = await pobierzPlik(kolekcja, String(plik))
    expect(odp.status).toBe(200)
    expect(odp.headers.get('cache-control')).toBe(CACHE_PLIKU_PUBLICZNEGO)
    await odp.body?.cancel()

    const zakres = await pobierzPlik(kolekcja, String(plik), { Range: 'bytes=0-15' })
    expect(zakres.status).toBe(206)
    expect(zakres.headers.get('cache-control')).toBe(CACHE_PLIKU_PUBLICZNEGO)
    await zakres.body?.cancel()
  })

  it('publiczny cache tylko w kolekcjach z odczytem dla gościa', async () => {
    const zCache = (await config).collections.filter(
      (k) => k.upload && k.upload.modifyResponseHeaders === naglowkiPlikuPublicznego,
    )
    expect(zCache.map((k) => k.slug).sort()).toEqual(['media', 'modele3d'])
    for (const kolekcja of zCache) {
      const odczyt = (kolekcja as CollectionConfig).access?.read
      expect(typeof odczyt, `${kolekcja.slug}: brak reguły odczytu`).toBe('function')
      const gosc = { user: null, payload } as unknown as PayloadRequest
      const wynik = await (odczyt as NonNullable<typeof odczyt>)({ req: gosc })
      expect(
        wynik,
        `${kolekcja.slug}: odczyt nie jest publiczny, a plik dostaje cache public`,
      ).toBe(true)
    }
  })

  it('Next trzyma zoptymalizowane zdjęcia co najmniej dobę', () => {
    expect(konfiguracjaNext.images?.minimumCacheTTL).toBe(CACHE_MINIATUR_S)
  })
})
