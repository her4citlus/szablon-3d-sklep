/**
 * `POST /api/panel/kopia-zapasowa` — spójna kopia bazy SQLite do pobrania z panelu.
 *
 * Tylko zalogowany administrator (`../dostep.ts`: gość 401, klient 403). Sesja z ciasteczka
 * przechodzi kontrolę CSRF Payload (`csrf` w konfiguracji): POST z obcej domeny nie jest
 * rozpoznawany jako zalogowany. Limit prób na konto (`limitProb.ts`, `kopiaZapasowa`).
 * Klient nie podaje żadnych parametrów: ścieżka bazy pochodzi z `DATABASE_URL`.
 *
 * Kopia powstaje poleceniem SQLite `VACUUM INTO` (spójny obraz także przy działającym sklepie,
 * tak samo jak `pnpm backup`) do nowego katalogu tymczasowego systemu. Plik idzie strumieniem
 * do przeglądarki, a katalog jest usuwany po zamknięciu strumienia (także po przerwaniu).
 * Kopia nie zawiera wgranych plików (zdjęcia, modele 3D) — pełną kopię robi `pnpm backup`.
 */
import { createReadStream } from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'

import type { Endpoint, PayloadRequest } from 'payload'

import { CZEKANIE_NA_BLOKADE_MS } from '@/lib/baza/sqlite'
import { KOMUNIKAT_LIMITU, sprawdzLimit } from '@/lib/bezpieczenstwo/limitProb'
import { STREFA_SKLEPU } from '@/panel/eksport/csv'

import { BEZ_CACHE, bladPanelu, wymagajAdministratora } from '../dostep'

export const SCIEZKA_KOPII = '/panel/kopia-zapasowa'
const DOMYSLNA_BAZA = 'file:./dane/sklep.db'

/** Plik bazy z `DATABASE_URL` (`file:./dane/sklep.db`, `file:C:/…`) albo `null`, gdy to nie plik. */
export function sciezkaPlikuBazy(
  url = process.env.DATABASE_URL || DOMYSLNA_BAZA,
  katalog = process.cwd(),
): string | null {
  if (!url.startsWith('file:')) return null
  const sciezka = url.slice('file:'.length).replace(/^\/\/(?=[A-Za-z]:|\/)/, '')
  return sciezka ? path.resolve(katalog, sciezka) : null
}

const formatZnacznika = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: STREFA_SKLEPU,
})

/** „kopia-sklepu-2026-12-14_1530.db” — data i godzina w czasie polskim. */
export function nazwaPlikuKopii(teraz: Date): string {
  const c = Object.fromEntries(formatZnacznika.formatToParts(teraz).map((p) => [p.type, p.value]))
  return `kopia-sklepu-${c.year}-${c.month}-${c.day}_${c.hour}${c.minute}.db`
}

/**
 * `node:sqlite` przez `process.getBuiltinModule`, nie `import` ani `createRequire`: moduł istnieje
 * tylko z przedrostkiem `node:`, więc Vite (testy w środowisku przeglądarki ładują konfigurację
 * z tym endpointem) przerywa budowanie, a Turbopack nie umie go podać przez `createRequire`.
 * Wywołanie w czasie działania obu omija; wymaga Node 22.3+ (`engines`: od 22.23).
 */
const wczytajSqlite = (): typeof import('node:sqlite') => {
  const modul = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite') | undefined
  if (!modul) throw new Error('Ta wersja Node nie ma modułu node:sqlite.')
  return modul
}

/**
 * Spójny obraz bazy w pliku `cel` (SQLite `VACUUM INTO`, osobne połączenie tylko do odczytu).
 * Przy trybie WAL widzi też zapisy jeszcze w pliku `-wal`, a kopia jest samodzielnym plikiem .db.
 */
async function migawkaBazy(zrodlo: string, cel: string): Promise<void> {
  const { DatabaseSync } = wczytajSqlite()
  const baza = new DatabaseSync(zrodlo, { readOnly: true, timeout: CZEKANIE_NA_BLOKADE_MS })
  try {
    baza.prepare('VACUUM INTO ?').run(cel)
  } finally {
    baza.close()
  }
}

const usun = (katalog: string): Promise<void> =>
  fs.rm(katalog, { recursive: true, force: true }).catch(() => undefined)

/** Jedna kopia naraz w procesie — druga prośba w trakcie dostaje 409. */
let trwaKopia = false

export async function obsluzKopie(req: PayloadRequest): Promise<Response> {
  const administrator = wymagajAdministratora(req)
  if (administrator instanceof Response) return administrator

  const limit = sprawdzLimit('kopiaZapasowa', String(administrator.id))
  if (!limit.dozwolone) {
    return new Response(JSON.stringify({ blad: KOMUNIKAT_LIMITU }), {
      status: 429,
      headers: {
        ...BEZ_CACHE,
        'Content-Type': 'application/json',
        'Retry-After': String(limit.ponowZaS),
      },
    })
  }
  const zrodlo = sciezkaPlikuBazy()
  if (!zrodlo) {
    return bladPanelu(501, 'Ta baza nie jest plikiem SQLite — kopię zrób narzędziami serwera bazy.')
  }
  if (trwaKopia) return bladPanelu(409, 'Kopia już powstaje. Poczekaj chwilę i spróbuj ponownie.')

  trwaKopia = true
  const katalog = await fs.mkdtemp(path.join(os.tmpdir(), 'sklep-kopia-'))
  try {
    const plik = path.join(katalog, 'kopia.db')
    await migawkaBazy(zrodlo, plik)
    const { size } = await fs.stat(plik)
    const strumien = createReadStream(plik)
    strumien.once('close', () => void usun(katalog))
    req.payload.logger.info({ msg: `Panel: kopia bazy pobrana przez ${administrator.email}.` })
    return new Response(Readable.toWeb(strumien) as ReadableStream<Uint8Array>, {
      status: 200,
      headers: {
        ...BEZ_CACHE,
        'Content-Type': 'application/vnd.sqlite3',
        'Content-Length': String(size),
        'Content-Disposition': `attachment; filename="${nazwaPlikuKopii(new Date())}"`,
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (blad) {
    await usun(katalog)
    req.payload.logger.error({ err: blad, msg: 'Panel: błąd tworzenia kopii bazy.' })
    return bladPanelu(500, 'Nie udało się przygotować kopii. Spróbuj ponownie za chwilę.')
  } finally {
    trwaKopia = false
  }
}

export const endpointKopii: Endpoint = { path: SCIEZKA_KOPII, method: 'post', handler: obsluzKopie }
