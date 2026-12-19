// @vitest-environment node
// Czyste części migracji: rodzaj bazy dla `pnpm aktualizuj` i zaległe migracje dla strażnika startu.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  POLECENIE_AKTUALIZACJI,
  komunikatZaleglychMigracji,
  wykonaneMigracjeZPliku,
  zalegleMigracje,
} from '@/lib/baza/migracje'
import { rodzajBazy } from '@/seed/planAktualizacji'

const sqlite = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite')

describe('rodzaj bazy', () => {
  it('bez tabel (poza wewnętrznymi SQLite) to pusta baza', () => {
    expect(rodzajBazy([], [])).toBe('pusta')
    expect(rodzajBazy([{ nazwa: 'sqlite_sequence', wiersze: 0 }], [])).toBe('pusta')
  })

  it('tabele bez wykonanej migracji (także ze znacznikiem push) to baza z push', () => {
    const tabele = [
      { nazwa: 'users', wiersze: 2 },
      { nazwa: 'payload_migrations', wiersze: 1 },
    ]
    expect(rodzajBazy(tabele, [])).toBe('push')
    expect(rodzajBazy(tabele, [{ batch: -1 }])).toBe('push')
  })

  it('co najmniej jedna wykonana migracja to baza z migracjami', () => {
    expect(rodzajBazy([{ nazwa: 'users', wiersze: 0 }], [{ batch: -1 }, { batch: 1 }])).toBe(
      'migracje',
    )
  })
})

describe('zaległe migracje', () => {
  const wKodzie = ['20261214_1_wersja_1_0_0', '20270101_1_nowe_pole']

  it('pomija wykonane, liczy tylko przebiegi > 0, zachowuje kolejność z kodu', () => {
    expect(zalegleMigracje(wKodzie, [])).toEqual(wKodzie)
    expect(zalegleMigracje(wKodzie, [{ name: 'dev', batch: -1 }])).toEqual(wKodzie)
    expect(zalegleMigracje(wKodzie, [{ name: '20261214_1_wersja_1_0_0', batch: 1 }])).toEqual([
      '20270101_1_nowe_pole',
    ])
    expect(
      zalegleMigracje(wKodzie, [
        { name: '20261214_1_wersja_1_0_0', batch: 1 },
        { name: '20270101_1_nowe_pole', batch: 2 },
      ]),
    ).toEqual([])
  })

  it('komunikat podaje polecenie aktualizacji i liczbę zaległych zmian', () => {
    const tekst = komunikatZaleglychMigracji(['a', 'b'])
    expect(tekst).toContain(POLECENIE_AKTUALIZACJI)
    expect(tekst).toContain('zaległe zmiany: 2')
    expect(komunikatZaleglychMigracji(['a'], true)).toContain('Nie ma jeszcze bazy')
  })
})

describe('odczyt migracji z pliku bazy (strażnik startu)', () => {
  it('brak pliku albo brak tabeli migracji daje null, tabela daje wiersze', () => {
    const katalog = fs.mkdtempSync(path.join(os.tmpdir(), 'sklep-stan-migracji-'))
    try {
      const plik = path.join(katalog, 'sklep.db')
      expect(wykonaneMigracjeZPliku(plik)).toBeNull()
      expect(fs.existsSync(plik)).toBe(false)

      const baza = new sqlite.DatabaseSync(plik)
      baza.exec('CREATE TABLE users (id integer PRIMARY KEY)')
      baza.close()
      expect(wykonaneMigracjeZPliku(plik)).toBeNull()

      const zMigracjami = new sqlite.DatabaseSync(plik)
      zMigracjami.exec(`
        CREATE TABLE payload_migrations (id integer PRIMARY KEY, name text, batch numeric);
        INSERT INTO payload_migrations (name, batch) VALUES ('dev', -1), ('20261214_1_wersja_1_0_0', 1);
      `)
      zMigracjami.close()
      expect(wykonaneMigracjeZPliku(plik)).toEqual([
        { name: 'dev', batch: -1 },
        { name: '20261214_1_wersja_1_0_0', batch: 1 },
      ])
    } finally {
      fs.rmSync(katalog, { recursive: true, force: true })
    }
  })
})
