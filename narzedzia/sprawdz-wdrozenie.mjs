#!/usr/bin/env node
/**
 * `pnpm sprawdz-wdrozenie` — lista kontrolna przed uruchomieniem sklepu na serwerze.
 *
 * Czyta zmienne tak jak `pnpm start` (pliki .env, .env.production, .env.production.local i zmienne
 * systemowe) i sprawdza je tymi samymi regułami, którymi aplikacja zatrzymuje start w produkcji
 * (src/lib/bezpieczenstwo/srodowisko.mjs). Wartości sekretów nigdy nie są wypisywane — tylko długości.
 *
 * Kod wyjścia: 0 — brak błędów (ostrzeżenia nie blokują), 1 — są błędy do poprawy.
 */
import { existsSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { sprawdzSrodowisko } from '../src/lib/bezpieczenstwo/srodowisko.mjs'

const katalog = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const wymagajZNext = createRequire(createRequire(import.meta.url).resolve('next/package.json'))
const { loadEnvConfig } = wymagajZNext('@next/env')

// `pnpm start` (next start) działa z NODE_ENV=production — sprawdzamy w tym samym trybie.
const nodeEnvZPowloki = process.env.NODE_ENV
loadEnvConfig(katalog, false, { info: () => {}, error: (...a) => console.error(...a) })
const env = { ...process.env, NODE_ENV: nodeEnvZPowloki ?? 'production' }

const ZNAKI = { dobrze: '[ OK ]', ostrzezenie: '[UWAGA]', blad: '[BŁĄD]' }

/**
 * Czy baza ma wszystkie migracje z src/migrations (to samo sprawdza sklep przy starcie,
 * src/instrumentation-node.ts). Nazwy migracji jak w Payload: pliki .ts/.js bez index.
 * @returns {import('../src/lib/bezpieczenstwo/srodowisko.mjs').WynikSprawdzenia}
 */
function sprawdzMigracje() {
  const temat = 'Baza: migracje'
  const url = env.DATABASE_URL || 'file:./dane/sklep.db'
  if (!url.startsWith('file:')) {
    return {
      poziom: 'ostrzezenie',
      temat,
      komunikat: 'Baza spoza pliku: sprawdź ją sam (corepack pnpm migracje:stan).',
    }
  }
  const plik = path.resolve(katalog, url.slice('file:'.length).replace(/^\/\/(?=[A-Za-z]:|\/)/, ''))
  const doAktualizacji = `Uruchom: corepack pnpm aktualizuj (docs/WDROZENIE.md, „Aktualizacja sklepu”).`
  if (!existsSync(plik))
    return { poziom: 'blad', temat, komunikat: `Nie ma bazy ${url}. ${doAktualizacji}` }
  const wKodzie = readdirSync(path.join(katalog, 'src', 'migrations'))
    .filter((f) => /\.(ts|js)$/.test(f) && !/^index\./.test(f))
    .map((f) => f.split('.')[0])
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite')
  let wykonane = []
  try {
    const baza = new DatabaseSync(plik, { readOnly: true, timeout: 5000 })
    try {
      const jest = baza
        .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'payload_migrations'")
        .get()
      if (jest)
        wykonane = baza
          .prepare('SELECT name FROM payload_migrations WHERE batch > 0')
          .all()
          .map((w) => w.name)
    } finally {
      baza.close()
    }
  } catch (e) {
    return {
      poziom: 'blad',
      temat,
      komunikat: `Nie udało się odczytać bazy ${url}: ${e instanceof Error ? e.message : e}`,
    }
  }
  const zalegle = wKodzie.filter((n) => !wykonane.includes(n))
  return zalegle.length === 0
    ? {
        poziom: 'dobrze',
        temat,
        komunikat: `Baza ma wszystkie zmiany tej wersji sklepu (${wKodzie.length}).`,
      }
    : {
        poziom: 'blad',
        temat,
        komunikat: `Baza wymaga aktualizacji (zaległe zmiany: ${zalegle.length}). ${doAktualizacji}`,
      }
}

const wyniki = [...sprawdzSrodowisko(env), sprawdzMigracje()]

console.log('Sprawdzenie konfiguracji sklepu przed wdrożeniem\n')
for (const poziom of /** @type {const} */ (['blad', 'ostrzezenie', 'dobrze'])) {
  const grupa = wyniki.filter((w) => w.poziom === poziom)
  if (grupa.length === 0) continue
  const tytul = { blad: 'Do poprawy (blokuje)', ostrzezenie: 'Do sprawdzenia', dobrze: 'Dobrze' }[
    poziom
  ]
  console.log(`${tytul}:`)
  for (const w of grupa) console.log(`  ${ZNAKI[poziom]} ${w.temat}: ${w.komunikat}`)
  console.log('')
}

const bledy = wyniki.filter((w) => w.poziom === 'blad').length
const ostrzezenia = wyniki.filter((w) => w.poziom === 'ostrzezenie').length
if (bledy > 0) {
  console.log(
    `Wynik: ${bledy} błędów, ${ostrzezenia} ostrzeżeń. Popraw błędy przed uruchomieniem (docs/WDROZENIE.md).`,
  )
  process.exitCode = 1
} else {
  console.log(`Wynik: bez błędów, ${ostrzezenia} ostrzeżeń do przejrzenia.`)
}
