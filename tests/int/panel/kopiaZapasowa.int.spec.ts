// @vitest-environment node
/**
 * „Pobierz kopię zapasową”: POST `/api/panel/kopia-zapasowa` tylko dla administratora (gość 401,
 * klient 403, ciasteczko sesji z obcej domeny 401), plik jest poprawną bazą SQLite z tabelami
 * sklepu, nagłówki bez cache i z datą w nazwie, limit prób, plik tymczasowy usuwany po wysłaniu.
 */
import { randomUUID } from 'crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { REST_GET, REST_POST } from '@payloadcms/next/routes'

import config from '@/payload.config'
import { LIMITY, wyczyscLimity } from '@/lib/bezpieczenstwo/limitProb'
import { nazwaPlikuKopii, sciezkaPlikuBazy } from '@/panel/kopia/kopiaBazy'
import { zalogujRest } from '../../helpers/rest'
import { payloadTestowy } from '../../helpers/zamowienia'

const ADRES = 'http://localhost:3210'
let payload: Payload

const losoweIp = (): string =>
  `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.7`

async function nowyToken(rola: 'admin' | 'customer'): Promise<string> {
  const email = `kopia-${rola}-${randomUUID().slice(0, 8)}@test.local`
  const haslo = `Haslo-${randomUUID()}`
  await payload.create({
    collection: 'users',
    data: { email, password: haslo, roles: [rola] },
    overrideAccess: true,
  })
  return zalogujRest(email, haslo, losoweIp())
}

function kopia(naglowki: Record<string, string> = {}, metoda: 'POST' | 'GET' = 'POST') {
  const zadanie = new Request(new URL('/api/panel/kopia-zapasowa', ADRES), {
    method: metoda,
    headers: new Headers(naglowki),
  })
  const handler = metoda === 'POST' ? REST_POST(config) : REST_GET(config)
  return handler(zadanie, { params: Promise.resolve({ slug: ['panel', 'kopia-zapasowa'] }) })
}

const plikiTymczasowe = (): string[] =>
  fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('sklep-kopia-'))

beforeAll(async () => {
  payload = await payloadTestowy()
  wyczyscLimity()
})

describe('kopia zapasowa bazy z panelu', () => {
  it('gość 401, klient 403, ciasteczko administratora z obcej domeny 401', async () => {
    expect((await kopia()).status).toBe(401)
    expect((await kopia({ Authorization: `JWT ${await nowyToken('customer')}` })).status).toBe(403)
    const tokenAdmina = await nowyToken('admin')
    const zObcej = await kopia({
      cookie: `payload-token=${tokenAdmina}`,
      Origin: 'https://obca-strona.example',
    })
    expect(zObcej.status).toBe(401)
  })

  it('tylko POST: GET nie tworzy kopii', async () => {
    const odp = await kopia({ Authorization: `JWT ${await nowyToken('admin')}` }, 'GET')
    expect(odp.status).not.toBe(200)
    expect(odp.headers.get('content-disposition')).toBeNull()
  })

  it('administrator dostaje bazę SQLite z tabelami sklepu; plik tymczasowy znika', async () => {
    const przed = plikiTymczasowe()
    const odp = await kopia({ Authorization: `JWT ${await nowyToken('admin')}` })
    expect(odp.status).toBe(200)
    expect(odp.headers.get('cache-control')).toBe('no-store')
    expect(odp.headers.get('content-type')).toBe('application/vnd.sqlite3')
    expect(odp.headers.get('content-disposition')).toMatch(
      /^attachment; filename="kopia-sklepu-\d{4}-\d{2}-\d{2}_\d{4}\.db"$/,
    )
    const tresc = Buffer.from(await odp.arrayBuffer())
    expect(tresc.subarray(0, 16).toString('latin1')).toBe('SQLite format 3\0')
    expect(Number(odp.headers.get('content-length'))).toBe(tresc.length)

    const katalog = fs.mkdtempSync(path.join(os.tmpdir(), 'test-kopii-'))
    try {
      const plik = path.join(katalog, 'kopia.db')
      fs.writeFileSync(plik, tresc)
      const { DatabaseSync } = await import('node:sqlite')
      const baza = new DatabaseSync(plik, { readOnly: true })
      try {
        const tabele = (
          baza.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as {
            name: string
          }[]
        ).map((t) => t.name)
        expect(tabele).toEqual(expect.arrayContaining(['orders', 'products', 'users']))
        const ok = baza.prepare('PRAGMA integrity_check').get() as { integrity_check: string }
        expect(ok.integrity_check).toBe('ok')
      } finally {
        baza.close()
      }
    } finally {
      fs.rmSync(katalog, { recursive: true, force: true })
    }
    // Strumień zamknięty — katalog tymczasowy usunięty (bez nowych wpisów sklep-kopia-*).
    await new Promise((r) => setTimeout(r, 200))
    expect(plikiTymczasowe().filter((n) => !przed.includes(n))).toEqual([])
  })

  it('limit prób na konto administratora: po przekroczeniu 429 z Retry-After', async () => {
    wyczyscLimity()
    const token = await nowyToken('admin')
    for (let i = 0; i < LIMITY.kopiaZapasowa.limit; i++) {
      const odp = await kopia({ Authorization: `JWT ${token}` })
      expect(odp.status).toBe(200)
      await odp.arrayBuffer()
    }
    const ponad = await kopia({ Authorization: `JWT ${token}` })
    expect(ponad.status).toBe(429)
    expect(Number(ponad.headers.get('retry-after'))).toBeGreaterThan(0)
    expect(ponad.headers.get('content-disposition')).toBeNull()
    wyczyscLimity()
  })
})

describe('kopia: czyste funkcje', () => {
  it('ścieżka bazy z DATABASE_URL; inna baza niż plik — brak ścieżki', () => {
    const katalog = path.resolve('/sklep')
    expect(sciezkaPlikuBazy('file:./dane/sklep.db', katalog)).toBe(
      path.join(katalog, 'dane', 'sklep.db'),
    )
    expect(sciezkaPlikuBazy('libsql://baza.example', katalog)).toBeNull()
    expect(sciezkaPlikuBazy('file:', katalog)).toBeNull()
  })

  it('nazwa pliku z datą i godziną w czasie polskim', () => {
    expect(nazwaPlikuKopii(new Date('2026-12-31T23:30:00.000Z'))).toBe(
      'kopia-sklepu-2027-01-01_0030.db',
    )
  })
})
