// @vitest-environment node
/**
 * Migracje bazy i `pnpm aktualizuj` (src/seed/schemat.ts) na prawdziwych plikach SQLite
 * w katalogu tymczasowym — każde uruchomienie to osobny proces `payload run`, jak u sprzedawcy.
 *
 * - Test dryfu: pusta baza po samych migracjach ma schemat identyczny z tym, który daje kod
 *   (tryb „push” na pustej bazie). Czerwony, gdy ktoś zmieni kolekcję i nie doda migracji
 *   (wtedy także samo `pnpm aktualizuj` kończy się kodem 1).
 * - Pierwsze uruchomienie kończy się kodem 0, kolejne niczego nie zmienia.
 * - Baza z trybu „push” (sprzed migracji): przyjęta bez ruszania danych, z kopią — dopasowana do
 *   schematu migracji bazowej, potem kolejne migracje (dawny znacznik płatności staje się sprawą).
 * - Baza ze starszym schematem: bez zgody nic się nie zmienia; ze zgodą stare tabele idą do
 *   osobnego pliku, dane zostają, powstaje kopia.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { migrations } from '@/migrations'
import {
  CZAS_PROCESU_MS,
  SKRYPT_AKTUALIZACJI,
  czyTabela,
  liczby,
  migracjeWBazie,
  otworz,
  plikiObok,
  schemat,
  uruchom,
  wypelnij,
} from '../../helpers/bazaPliku'

const KORZEN = process.cwd()
const SKRYPT_PUSH = 'tests/helpers/bazaZPush.ts'
const CZAS_TESTU_MS = 4 * CZAS_PROCESU_MS
const TABELE_Z_DANYMI = ['users', 'products', 'orders'] as const
/** Po przyjęciu bazy z push: bazowa oznaczona w przebiegu 1, reszta wykonana w przebiegu 2. */
const PO_PRZYJECIU = migrations.map((m, i) => ({ name: m.name, batch: i === 0 ? 1 : 2 }))

let katalog: string
let bazaZPush: string

function kopiaBazy(nazwa: string): string {
  const cel = path.join(katalog, nazwa)
  fs.copyFileSync(bazaZPush, cel)
  return cel
}

beforeAll(async () => {
  katalog = fs.mkdtempSync(path.join(os.tmpdir(), 'sklep-migracje-'))
  bazaZPush = path.join(katalog, 'wzor-push.db')
  const wynik = await uruchom(SKRYPT_PUSH, bazaZPush)
  expect(wynik.wyjscie).toContain('BAZA_Z_PUSH gotowa')
  expect(wynik.kod).toBe(0)
  // Plik wzoru ma być samodzielny (bez -wal) — kopiujemy go zwykłym copyFileSync.
  const baza = otworz(bazaZPush, false)
  baza.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE')
  baza.close()
}, CZAS_PROCESU_MS)

afterAll(() => {
  if (katalog) fs.rmSync(katalog, { recursive: true, force: true })
})

describe('migracje: plik index.ts', () => {
  it('wymienia każdą migrację z katalogu, w kolejności, i każda ma zapis schematu (.json)', () => {
    const katalogMigracji = path.join(KORZEN, 'src', 'migrations')
    const pliki = fs
      .readdirSync(katalogMigracji)
      .filter((f) => /\.(ts|js)$/.test(f) && !/^index\.(ts|js)$/.test(f))
      .map((f) => f.replace(/\.(ts|js)$/, ''))
      .sort()
    expect(migrations.map((m) => m.name)).toEqual(pliki)
    for (const nazwa of pliki) {
      expect(fs.existsSync(path.join(katalogMigracji, `${nazwa}.json`))).toBe(true)
    }
  })
})

describe('pnpm aktualizuj na pustej bazie', () => {
  let nowa: string

  it(
    'jedno uruchomienie kończy się kodem 0, a schemat jest identyczny z wymaganym przez kod (dryf)',
    async () => {
      nowa = path.join(katalog, 'nowa.db')
      const wynik = await uruchom(SKRYPT_AKTUALIZACJI, nowa)
      expect(wynik.wyjscie).toContain('Baza sklepu jest aktualna')
      expect(wynik.wyjscie).not.toContain('jeszcze raz')
      expect(wynik.kod).toBe(0)

      const zMigracji = schemat(nowa)
      const zKodu = schemat(bazaZPush)
      const rozne = [...new Set([...zMigracji.keys(), ...zKodu.keys()])].filter(
        (klucz) => zMigracji.get(klucz) !== zKodu.get(klucz),
      )
      // Pusta lista = migracje dają dokładnie schemat kodu. Coś tu jest? Brakuje migracji po
      // zmianie kolekcji: corepack pnpm migracja:nowa <nazwa> (docs/WDROZENIE.md, „Nowa migracja”).
      expect(rozne).toEqual([])
      expect(migracjeWBazie(nowa)).toEqual(migrations.map((m) => ({ name: m.name, batch: 1 })))
      expect(plikiObok(nowa, 'przed-aktualizacja')).toEqual([])
    },
    CZAS_TESTU_MS,
  )

  it(
    'ponowne uruchomienie niczego nie zmienia i nie robi kopii',
    async () => {
      const przed = schemat(nowa)
      const wynik = await uruchom(SKRYPT_AKTUALIZACJI, nowa)
      expect(wynik.wyjscie).toContain('Nic nie zmieniono')
      expect(wynik.kod).toBe(0)
      expect(schemat(nowa)).toEqual(przed)
      expect(migracjeWBazie(nowa)).toEqual(migrations.map((m) => ({ name: m.name, batch: 1 })))
      expect(plikiObok(nowa, 'przed-aktualizacja')).toEqual([])
    },
    CZAS_TESTU_MS,
  )
})

/**
 * Baza z push w kształcie sprzed spraw płatności (jak u sprzedawcy przed tą wersją): bez tabeli
 * `sprawy_platnosci`, z jednym znacznikiem w kolumnach `orders.platnosc_do_wyjasnienia_*`.
 */
function zeZnacznikiemWZamowieniu(plik: string): void {
  const baza = otworz(plik, false)
  try {
    baza.exec(`
      DROP TABLE sprawy_platnosci;
      ALTER TABLE orders ADD platnosc_do_wyjasnienia_powod text;
      ALTER TABLE orders ADD platnosc_do_wyjasnienia_zgloszono_o text;
      ALTER TABLE orders ADD platnosc_do_wyjasnienia_kwota_grosze numeric;
      ALTER TABLE orders ADD platnosc_do_wyjasnienia_waluta text;
      ALTER TABLE orders ADD platnosc_do_wyjasnienia_dostawca text;
      ALTER TABLE orders ADD platnosc_do_wyjasnienia_id_platnosci text;
      UPDATE orders SET platnosc_do_wyjasnienia_powod = 'zwrot',
        platnosc_do_wyjasnienia_zgloszono_o = '2026-12-01T10:00:00.000Z',
        platnosc_do_wyjasnienia_kwota_grosze = 2500, platnosc_do_wyjasnienia_waluta = 'PLN',
        platnosc_do_wyjasnienia_dostawca = 'stripe', platnosc_do_wyjasnienia_id_platnosci = 'cs_1'
      WHERE id = 2;
    `)
  } finally {
    baza.close()
  }
}

function sprawy(plik: string): Record<string, unknown>[] {
  const baza = otworz(plik)
  try {
    return baza
      .prepare('SELECT zamowienie_id, powod, kwota_grosze, klucz FROM sprawy_platnosci ORDER BY id')
      .all()
      .map((w) => ({ ...w }))
  } finally {
    baza.close()
  }
}

describe('pnpm aktualizuj na bazie sprzed migracji (tryb „push”)', () => {
  it(
    'przyjmuje bazę: dane zostają, znacznik płatności staje się sprawą, migracje oznaczone, jest kopia',
    async () => {
      const plik = kopiaBazy('przyjecie.db')
      for (const tabela of TABELE_Z_DANYMI) wypelnij(plik, tabela, 3)
      zeZnacznikiemWZamowieniu(plik)
      const przed = liczby(plik, TABELE_Z_DANYMI)

      const wynik = await uruchom(SKRYPT_AKTUALIZACJI, plik)
      expect(wynik.wyjscie).toContain('przyjęta z wcześniejszej wersji')
      expect(wynik.kod).toBe(0)

      expect(liczby(plik, TABELE_Z_DANYMI)).toEqual(przed)
      expect(przed).toEqual({ users: 3, products: 3, orders: 3 })
      expect(migracjeWBazie(plik)).toEqual(PO_PRZYJECIU)
      expect(sprawy(plik)).toEqual([
        { zamowienie_id: 2, powod: 'zwrot', kwota_grosze: 2500, klucz: '2|zwrot|cs_1|2500' },
      ])
      const kopie = plikiObok(plik, 'przed-aktualizacja')
      expect(kopie).toHaveLength(1)
      expect(liczby(kopie[0]!, TABELE_Z_DANYMI)).toEqual(przed)
    },
    CZAS_TESTU_MS,
  )

  it(
    'starszy schemat: bez zgody nic nie zmienia, ze zgodą przenosi stare tabele; dane zostają',
    async () => {
      const plik = kopiaBazy('stara.db')
      for (const tabela of TABELE_Z_DANYMI) wypelnij(plik, tabela, 2)
      // Starsza wersja sklepu: bez tabeli opinii i bez kolumny własnego napisu, za to z tabelami
      // dawnych kolekcji („Strony” z danymi, „Formularze” puste).
      const baza = otworz(plik, false)
      baza.exec(`
        DROP TABLE opinie;
        ALTER TABLE products DROP COLUMN wlasny_napis_etykieta;
        CREATE TABLE pages (id integer PRIMARY KEY NOT NULL, title text);
        INSERT INTO pages (title) VALUES ('O nas');
        CREATE TABLE forms (id integer PRIMARY KEY NOT NULL);
      `)
      baza.close()
      const przed = liczby(plik, TABELE_Z_DANYMI)

      const bezZgody = await uruchom(SKRYPT_AKTUALIZACJI, plik)
      expect(bezZgody.wyjscie).toContain('przenies-stare-tabele')
      expect(bezZgody.kod).toBe(1)
      expect(czyTabela(plik, 'pages')).toBe(true)
      expect(czyTabela(plik, 'forms')).toBe(true)
      expect(czyTabela(plik, 'opinie')).toBe(false)
      expect(migracjeWBazie(plik)).toEqual([{ name: 'dev', batch: -1 }])
      expect(plikiObok(plik, 'przed-aktualizacja')).toEqual([])

      const zeZgoda = await uruchom(SKRYPT_AKTUALIZACJI, plik, ['przenies-stare-tabele'])
      expect(zeZgoda.wyjscie).toContain('Baza sklepu jest aktualna')
      expect(zeZgoda.kod).toBe(0)
      expect(liczby(plik, TABELE_Z_DANYMI)).toEqual(przed)
      expect(czyTabela(plik, 'pages')).toBe(false)
      expect(czyTabela(plik, 'forms')).toBe(false)
      expect(czyTabela(plik, 'opinie')).toBe(true)
      expect(migracjeWBazie(plik)).toEqual(PO_PRZYJECIU)
      const kopie = plikiObok(plik, 'przed-aktualizacja')
      expect(kopie).toHaveLength(1)
      expect(liczby(kopie[0]!, [...TABELE_Z_DANYMI, 'pages'])).toEqual({ ...przed, pages: 1 })
      const archiwa = plikiObok(plik, 'stare-tabele')
      expect(archiwa).toHaveLength(1)
      expect(liczby(archiwa[0]!, ['pages'])).toEqual({ pages: 1 })

      const ponownie = await uruchom(SKRYPT_AKTUALIZACJI, plik)
      expect(ponownie.wyjscie).toContain('Nic nie zmieniono')
      expect(ponownie.kod).toBe(0)
      expect(plikiObok(plik, 'przed-aktualizacja')).toHaveLength(1)
    },
    CZAS_TESTU_MS,
  )
})
