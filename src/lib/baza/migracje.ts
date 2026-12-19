/**
 * Stan migracji bazy: które migracje z `src/migrations` baza ma już za sobą, a które czekają.
 *
 * Schemat bazy zmienia tylko `pnpm aktualizuj` (src/seed/schemat.ts). Tu są wspólne części dla
 * miejsc, które mają odmówić pracy na bazie z zaległymi migracjami, zamiast po cichu działać na
 * niezgodnym schemacie: start serwera (`src/instrumentation-node.ts`), `pnpm seed`,
 * `pnpm admin:utworz` i przygotowanie bazy testów (`tests/helpers/bazaTestowa.ts`).
 *
 * Wykonana migracja to wiersz w tabeli `payload_migrations` z numerem przebiegu (`batch`) większym
 * od zera. Wiersz z `batch = -1` zostawia tryb „push” Payload — nie oznacza żadnej migracji.
 */
import fs from 'node:fs'

import type { Payload } from 'payload'

import { adapterSqlite } from './sqlite'

/** Jedno polecenie dla sprzedawcy: kopia bazy i zaległe migracje (docs/WDROZENIE.md). */
export const POLECENIE_AKTUALIZACJI = 'corepack pnpm aktualizuj'

export interface WierszMigracji {
  name: string
  batch: number
}

/** Migracje z kodu, których baza jeszcze nie ma (w kolejności z `src/migrations/index.ts`). */
export function zalegleMigracje(
  wKodzie: readonly string[],
  wykonane: readonly WierszMigracji[],
): string[] {
  const zrobione = new Set(wykonane.filter((w) => Number(w.batch) > 0).map((w) => w.name))
  return wKodzie.filter((nazwa) => !zrobione.has(nazwa))
}

/** Komunikat dla sprzedawcy: baza wymaga aktualizacji, z poleceniem do wykonania. */
export function komunikatZaleglychMigracji(zalegle: readonly string[], bezBazy = false): string {
  const powod = bezBazy
    ? 'Nie ma jeszcze bazy sklepu albo jest pusta.'
    : `Baza sklepu wymaga aktualizacji (zaległe zmiany: ${zalegle.length}).`
  return [
    powod,
    'Zatrzymaj sklep i uruchom w katalogu sklepu:',
    `  ${POLECENIE_AKTUALIZACJI}`,
    'Polecenie zrobi kopię bazy i dopasuje ją do tej wersji sklepu (docs/WDROZENIE.md, „Aktualizacja sklepu”).',
  ].join('\n')
}

type Sqlite = typeof import('node:sqlite')

/**
 * `node:sqlite` przez `process.getBuiltinModule` (jak w `src/panel/kopia/kopiaBazy.ts`): Turbopack
 * i Vite nie umieją podać tego modułu przez zwykły `import`.
 */
function sqlite(): Sqlite {
  const modul = process.getBuiltinModule('node:sqlite') as Sqlite | undefined
  if (!modul)
    throw new Error('Ta wersja Node.js nie ma modułu node:sqlite (potrzebny Node 22.13+).')
  return modul
}

/**
 * Wykonane migracje z pliku bazy, bez Payload i bez zapisu (tylko odczyt).
 * `null`, gdy pliku nie ma albo baza nie ma tabeli migracji. Plik, którego nie da się otworzyć,
 * daje błąd (nie `null`).
 */
export function wykonaneMigracjeZPliku(plik: string): WierszMigracji[] | null {
  if (!fs.existsSync(plik)) return null
  const { DatabaseSync } = sqlite()
  // Plik jest, ale nie da się go otworzyć (uprawnienia, uszkodzenie): błąd idzie dalej z przyczyną,
  // zamiast udawać brak bazy.
  const baza = new DatabaseSync(plik, { readOnly: true, timeout: 5000 })
  try {
    const tabela = baza
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'payload_migrations'",
      )
      .get()
    if (!tabela) return null
    return baza
      .prepare('SELECT name, batch FROM payload_migrations')
      .all()
      .map((w) => ({ name: String(w.name), batch: Number(w.batch) }))
  } finally {
    baza.close()
  }
}

/** Nazwy migracji z kodu sklepu (`src/migrations/index.ts`). */
export async function migracjeWKodzie(): Promise<string[]> {
  const { migrations } = await import('../../migrations')
  return migrations.map((m) => m.name)
}

/**
 * Dla poleceń uruchamianych przez `payload run` (seed, admin:utworz): rzuca błędem z poleceniem
 * aktualizacji, gdy baza ma zaległe migracje.
 */
export async function wymagajAktualnejBazy(payload: Payload): Promise<void> {
  const { client } = adapterSqlite(payload)
  const { rows } = await client.execute(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'payload_migrations'",
  )
  const wykonane: WierszMigracji[] =
    rows.length === 0
      ? []
      : (await client.execute('SELECT name, batch FROM payload_migrations')).rows.map((w) => ({
          name: String(w.name),
          batch: Number(w.batch),
        }))
  const zalegle = zalegleMigracje(await migracjeWKodzie(), wykonane)
  if (zalegle.length > 0) throw new Error(komunikatZaleglychMigracji(zalegle, rows.length === 0))
}
