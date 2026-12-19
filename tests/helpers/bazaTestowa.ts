/**
 * Globalne przygotowanie testów integracyjnych: kopia bazy po `pnpm seed` do katalogu tymczasowego.
 * Testy zamówień tworzą zamówienia, klientów i koszyki — dzięki kopii baza robocza (`dane/sklep.db`)
 * zostaje nietknięta, a każdy przebieg startuje z tego samego stanu.
 */
import fs from 'fs'
import path from 'path'

import {
  komunikatZaleglychMigracji,
  migracjeWKodzie,
  wykonaneMigracjeZPliku,
  zalegleMigracje,
} from '../../src/lib/baza/migracje'
import { SCIEZKA_BAZY_TESTOWEJ } from './sciezkaBazyTestowej'

export default async function przygotujBazeTestowa(): Promise<void> {
  const zrodlo = path.resolve(process.cwd(), 'dane/sklep.db')
  if (!fs.existsSync(zrodlo)) {
    throw new Error(
      'Brak dane/sklep.db — uruchom najpierw `corepack pnpm aktualizuj` i `corepack pnpm seed`.',
    )
  }
  for (const koncowka of ['', '-wal', '-shm', '-journal']) {
    fs.rmSync(`${SCIEZKA_BAZY_TESTOWEJ}${koncowka}`, { force: true })
  }
  // Baza pracuje w trybie WAL: zwykłe skopiowanie pliku .db przy działającym `dev` pominęłoby zapisy
  // z pliku -wal. `VACUUM INTO` daje spójną, samodzielną kopię (moduł przez getBuiltinModule — Vite
  // nie umie podać `node:sqlite` przez import).
  const sqlite = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite')
  const baza = new sqlite.DatabaseSync(zrodlo, { readOnly: true, timeout: 5000 })
  try {
    baza.prepare('VACUUM INTO ?').run(SCIEZKA_BAZY_TESTOWEJ)
  } finally {
    baza.close()
  }
  // Payload nie dopasowuje już schematu sam (bez trybu „push”): testy na bazie z zaległymi
  // migracjami wywracałyby się dopiero na brakujących kolumnach.
  const wykonane = wykonaneMigracjeZPliku(SCIEZKA_BAZY_TESTOWEJ)
  const zalegle = zalegleMigracje(await migracjeWKodzie(), wykonane ?? [])
  if (zalegle.length > 0) {
    throw new Error(
      `dane/sklep.db: ${komunikatZaleglychMigracji(zalegle, wykonane === null)}\nPotem: corepack pnpm seed.`,
    )
  }
}
