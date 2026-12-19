// @vitest-environment node
/**
 * Baza SQLite: tryb WAL i czekanie na zajętą bazę (src/lib/baza/sqlite.ts).
 *
 * Najważniejszy przypadek: @libsql/client po każdej transakcji otwiera nowe połączenie, które bez
 * poprawki ma `busy_timeout = 0` — kopia zapasowa albo drugi zapis dawałyby wtedy natychmiastowe
 * SQLITE_BUSY. Sprawdzamy też, że `VACUUM INTO` przy otwartej transakcji zapisu nie czeka i daje
 * samodzielny plik (tryb `delete`), bez zapisów niezatwierdzonych.
 */
import { randomUUID } from 'crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { CZEKANIE_NA_BLOKADE_MS, adapterSqlite, utrwalPragmyPolaczenia } from '@/lib/baza/sqlite'
import { payloadTestowy } from '../../helpers/zamowienia'

let payload: Payload
const sqlite = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite')

const pragma = async (nazwa: string): Promise<unknown> => {
  const wynik = await adapterSqlite(payload).client.execute(`PRAGMA ${nazwa}`)
  return Object.values(wynik.rows[0] ?? {})[0]
}

beforeAll(async () => {
  payload = await payloadTestowy()
})

describe('baza SQLite sklepu', () => {
  it('pracuje w trybie WAL i czeka na blokadę 5 s', async () => {
    expect(String(await pragma('journal_mode')).toLowerCase()).toBe('wal')
    expect(Number(await pragma('busy_timeout'))).toBe(CZEKANIE_NA_BLOKADE_MS)
  })

  // Kategorie próbne sprzątamy zawsze (także te z wcześniejszych, przerwanych przebiegów): zostawione
  // w bazie psują testy danych pokazowych, które liczą kategorie.
  afterAll(async () => {
    await payload.delete({
      collection: 'categories',
      where: { slug: { like: 'test-wal-' } },
      overrideAccess: true,
    })
  })

  it('czekanie zostaje po zapisach w transakcji (nowe połączenia libsql)', async () => {
    for (let i = 0; i < 3; i++) {
      const znak = randomUUID().slice(0, 8)
      await payload.create({
        collection: 'categories',
        data: { title: `Test WAL ${znak}`, slug: `test-wal-${znak}` },
        overrideAccess: true,
      })
    }
    expect(Number(await pragma('busy_timeout'))).toBe(CZEKANIE_NA_BLOKADE_MS)
    // synchronous = FULL (2) także na nowym połączeniu.
    expect(Number(await pragma('synchronous'))).toBe(2)
  })
})

describe('utrwalPragmyPolaczenia na osobnym kliencie', () => {
  let katalog: string
  beforeAll(() => {
    katalog = fs.mkdtempSync(path.join(os.tmpdir(), 'test-wal-'))
  })
  afterAll(() => {
    fs.rmSync(katalog, { recursive: true, force: true })
  })

  it('po każdym rozpoczęciu transakcji ustawia pragmy na następnym połączeniu (atrapa klienta)', async () => {
    const wykonane: string[] = []
    const atrapa = {
      execute: async (sql: string) => {
        wykonane.push(sql)
        return { rows: [] }
      },
      transaction: async () => {
        wykonane.push('BEGIN')
        return { commit: async () => undefined }
      },
    }
    type Klient = Parameters<typeof utrwalPragmyPolaczenia>[0]
    await utrwalPragmyPolaczenia(atrapa as unknown as Klient, 1234)
    await utrwalPragmyPolaczenia(atrapa as unknown as Klient, 1234) // drugi raz nie owija drugi raz
    expect(wykonane).toHaveLength(4)
    wykonane.length = 0
    await atrapa.transaction()
    expect(wykonane).toEqual(['BEGIN', 'PRAGMA busy_timeout = 1234', 'PRAGMA synchronous = FULL'])
  })

  it('VACUUM INTO przy otwartej transakcji zapisu: spójna, samodzielna kopia bez czekania', () => {
    const plik = path.join(katalog, 'sklep.db')
    const zapis = new sqlite.DatabaseSync(plik)
    zapis.exec('PRAGMA journal_mode = WAL; CREATE TABLE t (x); INSERT INTO t VALUES (1), (2);')
    zapis.exec('BEGIN IMMEDIATE; INSERT INTO t VALUES (3);')
    const kopia = path.join(katalog, 'kopia.db')
    const odczyt = new sqlite.DatabaseSync(plik, { readOnly: true, timeout: 100 })
    const start = Date.now()
    odczyt.prepare('VACUUM INTO ?').run(kopia)
    odczyt.close()
    expect(Date.now() - start).toBeLessThan(100)
    zapis.exec('COMMIT')
    zapis.close()

    const sprawdz = new sqlite.DatabaseSync(kopia, { readOnly: true })
    try {
      expect(sprawdz.prepare('SELECT count(*) AS n FROM t').get()).toEqual({ n: 2 })
      expect(sprawdz.prepare('PRAGMA journal_mode').get()).toEqual({ journal_mode: 'delete' })
    } finally {
      sprawdz.close()
    }
    expect(fs.existsSync(`${kopia}-wal`)).toBe(false)
  })
})
