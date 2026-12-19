// @vitest-environment node
/**
 * Migracja `20261217_*_sprawy_platnosci` na prawdziwym pliku SQLite w schemacie wersji 1.0.0:
 * dawny jeden znacznik „płatność do sprawdzenia” w zamówieniu (`orders.platnosc_do_wyjasnienia_*`)
 * staje się pierwszym wpisem w `sprawy_platnosci` — żadna sprawa nie ginie, zamówień tyle samo,
 * powstaje kopia, drugie uruchomienie nic nie zmienia. `down` przywraca kolumny z najnowszą
 * nierozstrzygniętą sprawą każdego zamówienia.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { migrations } from '@/migrations'
import { kluczSprawy, type SprawaDoWyjasnienia } from '@/platnosci/doWyjasnienia'
import {
  CZAS_PROCESU_MS,
  SKRYPT_AKTUALIZACJI,
  czyTabela,
  liczby,
  migracjeWBazie,
  otworz,
  plikiObok,
  uruchom,
  wypelnij,
} from '../../helpers/bazaPliku'

const CZAS_TESTU_MS = 4 * CZAS_PROCESU_MS
const BAZOWA = migrations[0]!.name
const SPRAWY = migrations.find((m) => m.name.endsWith('_sprawy_platnosci'))!.name
const KOLUMNY_ZNACZNIKA = [
  'platnosc_do_wyjasnienia_powod',
  'platnosc_do_wyjasnienia_zgloszono_o',
  'platnosc_do_wyjasnienia_kwota_grosze',
  'platnosc_do_wyjasnienia_waluta',
  'platnosc_do_wyjasnienia_dostawca',
  'platnosc_do_wyjasnienia_id_platnosci',
] as const

interface Znacznik extends SprawaDoWyjasnienia {
  zamowienie: number
  zgloszonoO: string
}

/** Trzy zamówienia ze znacznikiem (różne powody); zamówienia 4 i 5 bez znacznika. */
const ZNACZNIKI: Znacznik[] = [
  {
    zamowienie: 1,
    powod: 'kwota-niezgodna',
    zgloszonoO: '2026-12-01T10:00:00.000Z',
    kwotaGrosze: 100,
    waluta: 'PLN',
    dostawca: 'testowy',
    idPlatnosci: 'pi_test_1',
  },
  {
    zamowienie: 2,
    powod: 'zwrot',
    zgloszonoO: '2026-12-02T11:30:00.000Z',
    kwotaGrosze: 5000,
    waluta: 'PLN',
    dostawca: 'stripe',
    idPlatnosci: 'cs_test_2',
  },
  {
    zamowienie: 3,
    powod: 'brak-potwierdzenia',
    zgloszonoO: '2026-12-03T08:15:00.000Z',
    kwotaGrosze: null,
    waluta: null,
    dostawca: 'stripe',
    idPlatnosci: null,
  },
]

let katalog: string
let wzor: string

function kolumnyZamowien(plik: string): string[] {
  const baza = otworz(plik)
  try {
    return baza
      .prepare('PRAGMA table_info("orders")')
      .all()
      .map((k) => String(k.name))
  } finally {
    baza.close()
  }
}

function wierszeSpraw(plik: string): Record<string, unknown>[] {
  const baza = otworz(plik)
  try {
    return baza
      .prepare(
        'SELECT zamowienie_id, powod, zgloszono_o, kwota_grosze, waluta, dostawca, id_platnosci, klucz, rozstrzygnieta, created_at FROM sprawy_platnosci ORDER BY zamowienie_id, id',
      )
      .all()
      .map((w) => ({ ...w }))
  } finally {
    baza.close()
  }
}

function znacznikiZamowien(plik: string): Record<string, unknown>[] {
  const baza = otworz(plik)
  try {
    return baza
      .prepare(
        `SELECT id, ${KOLUMNY_ZNACZNIKA.join(', ')} FROM orders WHERE platnosc_do_wyjasnienia_zgloszono_o IS NOT NULL ORDER BY id`,
      )
      .all()
      .map((w) => ({ ...w }))
  } finally {
    baza.close()
  }
}

/** Spójna kopia pliku bazy (także gdy coś zostało w pliku -wal). */
function kopia(zrodlo: string, nazwa: string): string {
  const cel = path.join(katalog, nazwa)
  const baza = otworz(zrodlo)
  try {
    baza.prepare('VACUUM INTO ?').run(cel)
  } finally {
    baza.close()
  }
  return cel
}

/** Baza 1.0.0 z 5 zamówieniami, z czego 3 mają dawny znacznik. */
function bazaZeZnacznikami(nazwa: string): string {
  const plik = kopia(wzor, nazwa)
  wypelnij(plik, 'orders', 5)
  const baza = otworz(plik, false)
  try {
    const zapis = baza.prepare(
      `UPDATE orders SET ${KOLUMNY_ZNACZNIKA.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`,
    )
    for (const z of ZNACZNIKI) {
      zapis.run(
        z.powod,
        z.zgloszonoO,
        z.kwotaGrosze ?? null,
        z.waluta ?? null,
        z.dostawca,
        z.idPlatnosci,
        z.zamowienie,
      )
    }
  } finally {
    baza.close()
  }
  return plik
}

beforeAll(async () => {
  katalog = fs.mkdtempSync(path.join(os.tmpdir(), 'sklep-migracja-spraw-'))
  wzor = path.join(katalog, 'wersja-1-0-0.db')
  const wynik = await uruchom('tests/helpers/bazaWersji1.ts', wzor)
  expect(wynik.wyjscie).toContain('BAZA_WERSJI_1 gotowa')
  expect(wynik.kod).toBe(0)
  expect(migracjeWBazie(wzor)).toEqual([{ name: BAZOWA, batch: 1 }])
  expect(kolumnyZamowien(wzor)).toEqual(expect.arrayContaining([...KOLUMNY_ZNACZNIKA]))
}, CZAS_PROCESU_MS)

afterAll(() => {
  if (katalog) fs.rmSync(katalog, { recursive: true, force: true })
})

describe('aktualizacja bazy 1.0.0: znaczniki → sprawy płatności', () => {
  let plik: string

  it(
    'za pierwszym razem kod 0: każda dawna sprawa jest wpisem z tymi samymi danymi, zamówień tyle samo, jest kopia',
    async () => {
      plik = bazaZeZnacznikami('sprawy.db')
      expect(liczby(plik, ['orders'])).toEqual({ orders: 5 })

      const wynik = await uruchom(SKRYPT_AKTUALIZACJI, plik)
      expect(wynik.wyjscie).toContain('Gotowe. Baza sklepu jest aktualna (wykonane zmiany: 1)')
      expect(wynik.wyjscie).toContain('przeniesiono 3 znaczników')
      expect(wynik.kod).toBe(0)

      expect(liczby(plik, ['orders'])).toEqual({ orders: 5 })
      expect(migracjeWBazie(plik)).toEqual([
        { name: BAZOWA, batch: 1 },
        { name: SPRAWY, batch: 2 },
      ])
      expect(wierszeSpraw(plik)).toEqual(
        ZNACZNIKI.map((z) => ({
          zamowienie_id: z.zamowienie,
          powod: z.powod,
          zgloszono_o: z.zgloszonoO,
          kwota_grosze: z.kwotaGrosze,
          waluta: z.waluta,
          dostawca: z.dostawca,
          id_platnosci: z.idPlatnosci,
          // Klucz jak w kodzie sklepu: powtórka tej samej sprawy po aktualizacji nie doda wpisu.
          klucz: kluczSprawy(z.zamowienie, z),
          rozstrzygnieta: 0,
          created_at: z.zgloszonoO,
        })),
      )
      // Stare kolumny usunięte dopiero po przeniesieniu; kopia sprzed zmian ma je z danymi.
      expect(kolumnyZamowien(plik).filter((k) => k.startsWith('platnosc_do_wyjasnienia'))).toEqual(
        [],
      )
      const kopie = plikiObok(plik, 'przed-aktualizacja')
      expect(kopie).toHaveLength(1)
      expect(znacznikiZamowien(kopie[0]!)).toHaveLength(3)
      expect(liczby(kopie[0]!, ['orders'])).toEqual({ orders: 5 })
    },
    CZAS_TESTU_MS,
  )

  it(
    'drugie uruchomienie niczego nie zmienia',
    async () => {
      const przed = wierszeSpraw(plik)
      const wynik = await uruchom(SKRYPT_AKTUALIZACJI, plik)
      expect(wynik.wyjscie).toContain('Nic nie zmieniono')
      expect(wynik.kod).toBe(0)
      expect(wierszeSpraw(plik)).toEqual(przed)
      expect(liczby(plik, ['orders'])).toEqual({ orders: 5 })
      expect(plikiObok(plik, 'przed-aktualizacja')).toHaveLength(1)
    },
    CZAS_TESTU_MS,
  )

  it(
    'down: kolumny wracają z najnowszą nierozstrzygniętą sprawą zamówienia; ponowna aktualizacja przenosi je znowu',
    async () => {
      const cofana = kopia(plik, 'cofanie.db')
      const baza = otworz(cofana, false)
      try {
        // Zamówienie 1: sprawa rozstrzygnięta. Zamówienie 2: nowszy spór obok zwrotu.
        baza.exec('UPDATE sprawy_platnosci SET rozstrzygnieta = 1 WHERE zamowienie_id = 1')
        baza
          .prepare(
            "INSERT INTO sprawy_platnosci (zamowienie_id, powod, zgloszono_o, kwota_grosze, waluta, dostawca, id_platnosci, klucz, rozstrzygnieta) VALUES (2, 'spor', '2026-12-05T09:00:00.000Z', 5000, 'PLN', 'stripe', 'cs_test_2', '2|spor|cs_test_2|5000', 0)",
          )
          .run()
      } finally {
        baza.close()
      }

      const wynik = await uruchom('tests/helpers/cofnijMigracje.ts', cofana)
      expect(wynik.wyjscie).toContain(`COFNIETO ${SPRAWY}`)
      expect(wynik.wyjscie).toContain('wróciło 2 z 4 spraw')
      expect(wynik.kod).toBe(0)

      expect(czyTabela(cofana, 'sprawy_platnosci')).toBe(false)
      expect(migracjeWBazie(cofana)).toEqual([{ name: BAZOWA, batch: 1 }])
      expect(liczby(cofana, ['orders'])).toEqual({ orders: 5 })
      expect(znacznikiZamowien(cofana)).toEqual([
        {
          id: 2,
          platnosc_do_wyjasnienia_powod: 'spor',
          platnosc_do_wyjasnienia_zgloszono_o: '2026-12-05T09:00:00.000Z',
          platnosc_do_wyjasnienia_kwota_grosze: 5000,
          platnosc_do_wyjasnienia_waluta: 'PLN',
          platnosc_do_wyjasnienia_dostawca: 'stripe',
          platnosc_do_wyjasnienia_id_platnosci: 'cs_test_2',
        },
        {
          id: 3,
          platnosc_do_wyjasnienia_powod: 'brak-potwierdzenia',
          platnosc_do_wyjasnienia_zgloszono_o: '2026-12-03T08:15:00.000Z',
          platnosc_do_wyjasnienia_kwota_grosze: null,
          platnosc_do_wyjasnienia_waluta: null,
          platnosc_do_wyjasnienia_dostawca: 'stripe',
          platnosc_do_wyjasnienia_id_platnosci: null,
        },
      ])

      const ponownie = await uruchom(SKRYPT_AKTUALIZACJI, cofana)
      expect(ponownie.kod).toBe(0)
      expect(wierszeSpraw(cofana).map((w) => [w.zamowienie_id, w.powod])).toEqual([
        [2, 'spor'],
        [3, 'brak-potwierdzenia'],
      ])
    },
    CZAS_TESTU_MS,
  )
})
