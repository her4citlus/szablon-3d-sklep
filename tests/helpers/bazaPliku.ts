/**
 * Wspólne narzędzia testów migracji (tests/int/baza/*): osobny proces `payload run` na pliku SQLite
 * (jak u sprzedawcy) i odczyty pliku bazy przez `node:sqlite` (schemat, liczby wierszy, migracje).
 */
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const sqlite = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite')
const KORZEN = process.cwd()
const BIN_PAYLOAD = path.join(KORZEN, 'node_modules', 'payload', 'bin.js')
/** Jedno uruchomienie `payload run` to kilkanaście sekund (ładowanie konfiguracji przez tsx). */
export const CZAS_PROCESU_MS = 150_000
export const SKRYPT_AKTUALIZACJI = 'src/seed/schemat.ts'

export interface Wynik {
  kod: number
  wyjscie: string
}

/** `payload run <skrypt>` na podanym pliku bazy; zwraca kod wyjścia i całe wyjście. */
export function uruchom(skrypt: string, plik: string, argumenty: string[] = []): Promise<Wynik> {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    DATABASE_URL: `file:${plik.replace(/\\/g, '/')}`,
    NODE_ENV: 'development',
    NODE_OPTIONS: '--no-deprecation',
  }
  for (const nazwa of Object.keys(env)) if (nazwa.startsWith('VITEST')) delete env[nazwa]
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [BIN_PAYLOAD, 'run', skrypt, ...argumenty],
      { cwd: KORZEN, env, timeout: CZAS_PROCESU_MS, maxBuffer: 20 * 1024 * 1024 },
      (blad, stdout, stderr) => {
        const kod = blad ? (typeof blad.code === 'number' ? blad.code : 1) : 0
        resolve({ kod, wyjscie: `${stdout}\n${stderr}` })
      },
    )
  })
}

export function otworz(plik: string, tylkoOdczyt = true) {
  return new sqlite.DatabaseSync(plik, {
    readOnly: tylkoOdczyt,
    enableForeignKeyConstraints: false,
  })
}

/** Obiekty schematu (tabele, indeksy) z SQL bez różnic w białych znakach. */
export function schemat(plik: string): Map<string, string> {
  const baza = otworz(plik)
  try {
    const wiersze = baza
      .prepare(
        "SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name",
      )
      .all()
    return new Map(
      wiersze.map((w) => [
        `${w.type}:${w.name}`,
        String(w.sql ?? '')
          .replace(/\s+/g, ' ')
          .trim(),
      ]),
    )
  } finally {
    baza.close()
  }
}

export function liczby(plik: string, tabele: readonly string[]): Record<string, number> {
  const baza = otworz(plik)
  try {
    return Object.fromEntries(
      tabele.map((t) => [t, Number(baza.prepare(`SELECT count(*) AS n FROM "${t}"`).get()?.n)]),
    )
  } finally {
    baza.close()
  }
}

export function migracjeWBazie(plik: string): { name: string; batch: number }[] {
  const baza = otworz(plik)
  try {
    return baza
      .prepare('SELECT name, batch FROM payload_migrations ORDER BY name')
      .all()
      .map((w) => ({ name: String(w.name), batch: Number(w.batch) }))
  } finally {
    baza.close()
  }
}

export function czyTabela(plik: string, tabela: string): boolean {
  const baza = otworz(plik)
  try {
    return Boolean(
      baza.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(tabela),
    )
  } finally {
    baza.close()
  }
}

/** Wpisuje `ile` wierszy, wypełniając tylko kolumny wymagane (NOT NULL bez wartości domyślnej). */
export function wypelnij(plik: string, tabela: string, ile: number): void {
  const baza = otworz(plik, false)
  try {
    const kolumny = baza
      .prepare(`PRAGMA table_info("${tabela}")`)
      .all()
      .filter((k) => Number(k.notnull) === 1 && k.dflt_value === null && Number(k.pk) === 0)
    for (let i = 0; i < ile; i += 1) {
      const wartosci = kolumny.map((k) =>
        /int|num|real/i.test(String(k.type)) ? i + 1 : `test-${tabela}-${i}@przyklad.invalid`,
      )
      const nazwy = kolumny.map((k) => `"${String(k.name)}"`).join(', ')
      const znaki = kolumny.map(() => '?').join(', ')
      baza
        .prepare(
          kolumny.length
            ? `INSERT INTO "${tabela}" (${nazwy}) VALUES (${znaki})`
            : `INSERT INTO "${tabela}" DEFAULT VALUES`,
        )
        .run(...wartosci)
    }
  } finally {
    baza.close()
  }
}

/** Pliki obok bazy z danym dopiskiem (kopia przed aktualizacją, archiwum starych tabel). */
export function plikiObok(plik: string, dopisek: string): string[] {
  const { dir, name } = path.parse(plik)
  return fs
    .readdirSync(dir)
    .filter((f) => f.startsWith(`${name}-${dopisek}-`) && f.endsWith('.db'))
    .map((f) => path.join(dir, f))
}
