// @vitest-environment node
/**
 * Testy z audytu bezpieczeństwa: każdy pilnuje, żeby naprawione znalezisko nie wróciło.
 * Opis znaleziska i jego waga są w nazwie bloku `describe` i w komentarzach testu.
 *
 * Numery (A-xx) to numery znalezisk; te same numery pojawiają się w komentarzach kodu przy naprawach.
 */
import { randomUUID } from 'crypto'
import { existsSync, readdirSync, readFileSync } from 'fs'
import path from 'path'
import type { CollectionConfig, Field, FieldHook, Payload } from 'payload'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

// Poza żądaniem Next `headers()` rzuca — podstawiamy minimalną atrapę.
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-forwarded-for': '10.99.0.1' }),
}))
vi.mock('next/navigation', () => ({
  redirect: (adres: string) => {
    throw new Error(`NEXT_REDIRECT:${adres}`)
  },
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND')
  },
}))

import config from '@/payload.config'
import { adresKlienta } from '@/lib/bezpieczenstwo/limitProb'
import { podpisaneZdarzenieTestowe, NAGLOWEK_PODPISU_TESTOWEGO } from '@/platnosci/testowy'
import { obsluzWebhook } from '@/platnosci/webhook'
import { rest } from '../../helpers/rest'
import { payloadTestowy, wariantWazonu24, zamowienieGoscia } from '../../helpers/zamowienia'

let payload: Payload

beforeAll(async () => {
  payload = await payloadTestowy()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

const losoweIp = () => `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.7`

describe('A-01 pierwsze konto na pustej bazie zostaje administratorem (HIGH)', () => {
  it('rejestracja publiczna (REST) na pustej bazie nie nadaje roli admin', async () => {
    const cfg = await config
    const kolekcja = cfg.collections.find((k) => k.slug === 'users') as CollectionConfig
    const pole = kolekcja.fields.find(
      (f): f is Field & { name: string } => 'name' in f && f.name === 'roles',
    )!
    const haki = ((pole as { hooks?: { beforeChange?: FieldHook[] } }).hooks?.beforeChange ??
      []) as FieldHook[]

    // Pusta baza: wyszukiwanie użytkowników zwraca 0 dokumentów.
    const req = {
      payload: { find: async () => ({ totalDocs: 0, docs: [] }) },
      payloadAPI: 'REST',
      user: undefined,
    }
    let wartosc: unknown = ['customer']
    for (const hak of haki) {
      wartosc = await hak({ operation: 'create', req, value: wartosc } as never)
    }
    expect(wartosc).not.toContain('admin')
  })
})

describe('A-02 koszyk gościa bez limitu pozycji (HIGH, DoS)', () => {
  it('POST /api/carts odrzuca koszyk z 60 pozycjami (wycena i tak przyjmuje najwyżej 50)', async () => {
    const { produkt, wariant } = await wariantWazonu24(payload)
    const pozycje = Array.from({ length: 60 }, () => ({
      product: produkt,
      variant: wariant,
      quantity: 1,
    }))
    const odp = await rest('POST', '/carts', {
      body: { currency: 'PLN', items: pozycje },
      naglowki: { 'x-forwarded-for': losoweIp() },
    })
    expect(odp.status).toBeGreaterThanOrEqual(400)
    expect(odp.status).toBeLessThan(500)
  })
})

describe('A-03 podgląd szkiców /next/preview (MEDIUM)', () => {
  // Trasa podglądu włączała tryb szkicu Next. Witryna nigdy nie pokazywała szkiców, więc podgląd
  // usunięto razem z PREVIEW_SECRET (XII 2026). Test pilnuje, żeby trasa nie wróciła bez zabezpieczeń.
  it('trasa podglądu nie istnieje, a żadna kolekcja nie ma podglądu ani podglądu na żywo', () => {
    for (const trasa of ['next/preview', 'next/exit-preview']) {
      expect(existsSync(path.resolve(process.cwd(), 'src/app/(app)', trasa))).toBe(false)
    }
    for (const kolekcja of payload.config.collections) {
      expect(kolekcja.admin?.preview, kolekcja.slug).toBeUndefined()
      expect(kolekcja.admin?.livePreview, kolekcja.slug).toBeUndefined()
    }
  })
})

describe('A-04 akcja serwerowa „znajdź zamówienie” (MEDIUM)', () => {
  // Akcja logowała token dostępu i nie miała limitu wysyłek. Nowa witryna usunęła ją razem
  // z formularzem „znajdź zamówienie” (gość wraca do zamówienia linkiem z e-maila), więc test
  // pilnuje, żeby nie wróciła bez tych zabezpieczeń.
  it('akcja i formularz „znajdź zamówienie” z szablonu nie istnieją', () => {
    const katalog = path.resolve(process.cwd(), 'src/components/forms/FindOrderForm')
    expect(existsSync(katalog)).toBe(false)
  })

  it('poza panelem nie ma akcji serwerowych wysyłających e-maile', () => {
    const katalogi = ['src/app/(app)', 'src/components'].map((k) => path.resolve(process.cwd(), k))
    const zAkcja = katalogi
      .filter((k) => existsSync(k))
      .flatMap((k) =>
        readdirSync(k, { recursive: true, encoding: 'utf8' }).map((p) => path.join(k, p)),
      )
      .filter((p) => /\.(ts|tsx)$/.test(p))
      .filter((p) => {
        const tresc = readFileSync(p, 'utf8')
        return /['"]use server['"]/.test(tresc) && /sendEmail/.test(tresc)
      })
    expect(zAkcja).toEqual([])
  })
})

describe('A-05 hasło konta klienta (MEDIUM)', () => {
  it('rejestracja z hasłem „abc” (3 znaki) jest odrzucana', async () => {
    const odp = await rest('POST', '/users', {
      body: { email: `slabe-${randomUUID().slice(0, 8)}@test.local`, password: 'abc' },
      naglowki: { 'x-forwarded-for': losoweIp() },
    })
    expect(odp.status).toBe(400)
  })
})

describe('A-06 spóźniona płatność za anulowane zamówienie (MEDIUM, pieniądze bez śladu w bazie)', () => {
  it('po „nieudana”, a potem „opłacona” transakcja nie zostaje „failed” — wpłata jest widoczna dla sprzedawcy', async () => {
    const zamowienie = await zamowienieGoscia(payload, { platnosc: { dostawca: 'testowy' } })
    const transakcje = await payload.find({
      collection: 'transactions',
      where: { order: { equals: zamowienie.id } },
      depth: 0,
    })
    const transakcja = transakcje.docs[0]!
    const wyslij = async (typ: 'platnosc.nieudana' | 'platnosc.oplacona') => {
      const { cialo, naglowek } = podpisaneZdarzenieTestowe({
        typ,
        idPlatnosci: transakcja.idPlatnosci!,
        kwotaGrosze: transakcja.amount ?? 0,
        waluta: 'PLN',
      })
      return obsluzWebhook(
        payload,
        'testowy',
        cialo,
        new Headers({ [NAGLOWEK_PODPISU_TESTOWEGO]: naglowek }),
      )
    }
    await wyslij('platnosc.nieudana')
    const odp = await wyslij('platnosc.oplacona')
    expect(odp.status).toBe(200)

    const po = await payload.findByID({ collection: 'transactions', id: transakcja.id, depth: 0 })
    const zam = await payload.findByID({ collection: 'orders', id: zamowienie.id, depth: 0 })
    expect(zam.status).toBe('anulowane') // zamówienia nie wskrzeszamy
    expect(po.status).toBe('succeeded') // ale zapis, że pieniądze doszły, musi zostać
  })
})

describe('A-07 limit prób bez reverse proxy (MEDIUM)', () => {
  it('domyślna konfiguracja (bez ZAUFANE_PROXY) nie ufa adresowi z X-Forwarded-For podanemu przez klienta', () => {
    delete process.env.ZAUFANE_PROXY
    const adres = adresKlienta(new Headers({ 'x-forwarded-for': '203.0.113.9' }))
    expect(adres).not.toBe('203.0.113.9')
  })
})

describe('A-08 warianty nieopublikowanego produktu (LOW)', () => {
  it('publiczny odczyt wariantów produktu w wersji roboczej nie zwraca nic', async () => {
    const { produkt, wariant } = await wariantWazonu24(payload)
    await payload.update({ collection: 'products', id: produkt, data: { _status: 'draft' } })
    try {
      const odp = await rest('GET', `/variants?where[product][equals]=${produkt}&limit=1&depth=0`)
      expect(odp.json.totalDocs).toBe(0)
      const jeden = await rest('GET', `/variants/${wariant}?depth=0`)
      expect(jeden.status).toBe(404)
    } finally {
      await payload.update({ collection: 'products', id: produkt, data: { _status: 'published' } })
    }
  })
})

// Ostatni, bo czyści rejestr modułów.
describe('A-09 PAYLOAD_SECRET (MEDIUM)', () => {
  it('start w produkcji odmawia zbyt krótkiego sekretu (np. „abc”)', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('PAYLOAD_SECRET', 'abc')
    vi.resetModules()
    await expect(import('@/payload.config')).rejects.toThrow(/PAYLOAD_SECRET/)
  })
})
