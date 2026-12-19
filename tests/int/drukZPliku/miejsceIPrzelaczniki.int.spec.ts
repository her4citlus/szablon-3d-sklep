// @vitest-environment node
/**
 * Druk z pliku:
 * - formularz przyjmuje zapytania tylko przy obu przełącznikach (Druk z pliku → Przyjmuję zapytania
 *   i Treści sklepu → Przyjmuję druk z pliku klienta);
 * - górna granica zajętości katalogu plików: odmowa 507 z czytelnym komunikatem i jedno ostrzeżenie
 *   sprzedawcy na dobę;
 * - porządki usuwają pliki bez zapytania w bazie (starsze niż godzina).
 * Zajętość katalogu w teście granicy podaje atrapa (2 GB na dysku testów to za dużo).
 */
import { randomUUID } from 'crypto'
import { existsSync } from 'fs'
import { mkdtemp, rm, utimes } from 'fs/promises'
import os from 'os'
import path from 'path'
import type { Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import config from '@/payload.config'
import { REST_POST } from '@payloadcms/next/routes'
import { wyczyscLimity } from '@/lib/bezpieczenstwo/limitProb'
import { zOchronaPrzesylania } from '@/lib/bezpieczenstwo/przesylanie'
import { zapytajCzyPrzyjmuje } from '@/lib/drukZPliku/dane'
import { wyzerujAlarmMiejsca } from '@/lib/drukZPliku/endpoint'
import * as modulPlikow from '@/lib/drukZPliku/plik'
import { usunOsieroconePliki } from '@/lib/drukZPliku/porzadki'
import { MAKS_KATALOG_BAJTY, MIN_WIEK_OSIEROCONEGO_PLIKU_MS } from '@/lib/drukZPliku/stale'
import type { UstawieniaSklepu } from '@/payload-types'
import { payloadTestowy } from '../../helpers/zamowienia'
import { stlBinarny } from './pliki'

vi.mock('@/lib/drukZPliku/plik', async (oryginal) => {
  const modul = await oryginal<typeof import('@/lib/drukZPliku/plik')>()
  return { ...modul, zajeteMiejsce: vi.fn(modul.zajeteMiejsce) }
})

const ADRES = 'http://localhost:3210'
let payload: Payload
let origin = ADRES
let ustawieniaPrzed: UstawieniaSklepu | null = null
const post = zOchronaPrzesylania(REST_POST(config), payloadTestowy)

async function ustaw(przyjmuje: boolean, wTresciach: boolean): Promise<void> {
  await payload.updateGlobal({
    slug: 'ustawienia-sklepu',
    data: { drukZPliku: { przyjmuje }, tresci: { drukZPliku: wTresciach } },
    overrideAccess: true,
    context: { disableRevalidate: true },
  })
}

async function wyslijFormularz() {
  const dane = new FormData()
  const pola = {
    kolor: 'dowolny',
    ilosc: '1',
    uwagi: '',
    imie: 'Anna',
    email: `anna-${randomUUID().slice(0, 6)}@przyklad-sklepu.pl`,
    zgoda: 'tak',
    strona: '',
  }
  for (const [nazwa, wartosc] of Object.entries(pola)) dane.append(nazwa, wartosc)
  dane.append('plik', new Blob([new Uint8Array(stlBinarny(1))]), 'kostka.stl')
  const wzor = new Request(`${ADRES}/api/druk-z-pliku`, { method: 'POST', body: dane })
  const cialo = Buffer.from(await wzor.arrayBuffer())
  const zadanie = new Request(`${ADRES}/api/druk-z-pliku`, {
    method: 'POST',
    headers: {
      'content-type': wzor.headers.get('content-type') ?? '',
      'content-length': String(cialo.length),
      origin,
      'x-forwarded-for': `10.79.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
    },
    body: cialo,
  })
  const odp = await post(zadanie, { params: Promise.resolve({ slug: ['druk-z-pliku'] }) })
  return { status: odp.status, json: (await odp.json()) as Record<string, unknown> }
}

beforeAll(async () => {
  payload = await payloadTestowy()
  origin = payload.config.csrf[0] ?? ADRES
  ustawieniaPrzed = await payload.findGlobal({ slug: 'ustawienia-sklepu', overrideAccess: true })
  await payload.updateGlobal({
    slug: 'ustawienia-sklepu',
    data: { email: 'sprzedawca@sklep-testowy.pl' },
    overrideAccess: true,
    context: { disableRevalidate: true },
  })
})

beforeEach(() => {
  wyczyscLimity()
  wyzerujAlarmMiejsca()
  vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.mocked(modulPlikow.zajeteMiejsce).mockReset()
})

afterAll(async () => {
  await payload.delete({
    collection: 'zapytania-o-druk',
    where: { imie: { equals: 'Anna' } },
    overrideAccess: true,
  })
  await payload.updateGlobal({
    slug: 'ustawienia-sklepu',
    data: {
      email: ustawieniaPrzed?.email ?? null,
      drukZPliku: { przyjmuje: ustawieniaPrzed?.drukZPliku?.przyjmuje ?? false },
      tresci: { drukZPliku: ustawieniaPrzed?.tresci?.drukZPliku ?? true },
    },
    overrideAccess: true,
    context: { disableRevalidate: true },
  })
})

describe('dwa przełączniki', () => {
  it.each([
    [true, true, true],
    [true, false, false],
    [false, true, false],
    [false, false, false],
  ])('przyjmuje=%s, treści=%s → formularz działa: %s', async (przyjmuje, wTresciach, dziala) => {
    await ustaw(przyjmuje, wTresciach)
    expect(await zapytajCzyPrzyjmuje(payload)).toBe(dziala)
  })

  it('wyłączone „Treści sklepu → Przyjmuję druk z pliku” zamyka endpoint (404)', async () => {
    await ustaw(true, false)
    const odp = await wyslijFormularz()
    expect(odp.status).toBe(404)
  })
})

describe('granica zajętości katalogu', () => {
  it('ponad granicą: 507 z komunikatem dla klienta, jedno ostrzeżenie sprzedawcy na dobę', async () => {
    await ustaw(true, true)
    vi.mocked(modulPlikow.zajeteMiejsce).mockResolvedValue(MAKS_KATALOG_BAJTY)
    const pierwsza = await wyslijFormularz()
    expect(pierwsza.status).toBe(507)
    expect(pierwsza.json.rodzaj).toBe('blad')
    expect(pierwsza.json.komunikat).toMatch(/e-mailem/)
    const druga = await wyslijFormularz()
    expect(druga.status).toBe(507)
    const alarmy = vi
      .mocked(payload.sendEmail)
      .mock.calls.filter(([w]) =>
        String((w as { subject?: string }).subject).includes('brak miejsca'),
      )
    expect(alarmy).toHaveLength(1)
  })

  it('poniżej granicy formularz przyjmuje plik', async () => {
    await ustaw(true, true)
    vi.mocked(modulPlikow.zajeteMiejsce).mockResolvedValue(MAKS_KATALOG_BAJTY - 10 * 1024 * 1024)
    const odp = await wyslijFormularz()
    expect(odp.status).toBe(201)
  })
})

describe('porządki: pliki bez zapytania', () => {
  let katalog = ''

  beforeAll(async () => {
    katalog = await mkdtemp(path.join(os.tmpdir(), 'druk-osierocone-'))
  })

  afterAll(async () => {
    await rm(katalog, { recursive: true, force: true })
  })

  it('usuwa stary plik bez zapytania; zostawia plik z zapytaniem i świeży plik', async () => {
    const teraz = Date.now()
    const dawno = new Date(teraz - MIN_WIEK_OSIEROCONEGO_PLIKU_MS - 60_000)
    const osierocony = await modulPlikow.zapiszPlik(stlBinarny(1), 'stl', katalog)
    const uzywany = await modulPlikow.zapiszPlik(stlBinarny(1), 'stl', katalog)
    const swiezy = await modulPlikow.zapiszPlik(stlBinarny(1), 'stl', katalog)
    for (const nazwa of [osierocony, uzywany]) await utimes(path.join(katalog, nazwa), dawno, dawno)
    await payload.create({
      collection: 'zapytania-o-druk',
      data: {
        imie: 'Anna',
        email: 'osierocone@test.local',
        kolor: 'PLA — Grafit',
        ilosc: 1,
        stan: 'nowe',
        plik: { nazwa: 'a.stl', rozmiar: 134, rodzaj: 'stl', naDysku: uzywany },
      },
      overrideAccess: true,
    })

    expect(await usunOsieroconePliki(payload, teraz, katalog)).toBe(1)
    expect(existsSync(path.join(katalog, osierocony))).toBe(false)
    expect(existsSync(path.join(katalog, uzywany))).toBe(true)
    expect(existsSync(path.join(katalog, swiezy))).toBe(true)
    expect(await modulPlikow.zajeteMiejsce(katalog)).toBe(2 * stlBinarny(1).length)
  })
})
