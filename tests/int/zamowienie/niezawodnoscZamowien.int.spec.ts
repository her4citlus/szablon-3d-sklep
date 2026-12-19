// @vitest-environment node
/**
 * Ciche awarie przy składaniu i utrzymaniu zamówień: sieroty po błędzie składania, zamówienia online
 * bez potwierdzenia, zawieszony SMTP, warianty bez ceny, rok w numerze, obcięte dane pulpitu.
 */
import type { SQLiteAdapter } from '@payloadcms/db-sqlite'
import type { Payload, PayloadRequest } from 'payload'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { przeliczWarianty, ustawCeneWariantu } from '@/collections/Warianty/ceny'
import { nastepnyNumerZamowienia } from '@/collections/Zamowienia/hooki'
import { opcjeTransportuSmtp } from '@/lib/poczta/adapter'
import { sprawdzNieoplaconeOnline, wykonajPorzadki, zaplanujPorzadkiOkresowe } from '@/lib/porzadki'
import { pobierzDanePulpitu } from '@/panel/pulpit/dane'
import { sprawyZamowienia } from '@/platnosci/doWyjasnienia'
import { dostawcaStripe } from '@/platnosci/stripe'
import type { Cart, Order } from '@/payload-types'
import {
  daneZamowienia,
  koszykGoscia,
  nowyKlucz,
  payloadTestowy,
  zamowienieGoscia,
  zloz,
} from '../../helpers/zamowienia'

let payload: Payload

beforeAll(async () => {
  payload = await payloadTestowy()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

const PO_DOBIE = () => Date.now() + 26 * 3600 * 1000

const odczytaj = (id: Order['id']) =>
  payload.findByID({ collection: 'orders', id, depth: 0, overrideAccess: true })

/** Najnowsza sprawa „płatność do sprawdzenia” zamówienia (kolekcja `sprawy-platnosci`). */
const ostatniaSprawa = async (id: Order['id']) => (await sprawyZamowienia(payload, id)).at(-1)

const koszykZamowienia = async (z: Order): Promise<Cart> =>
  payload.findByID({
    collection: 'carts',
    id: typeof z.koszyk === 'object' && z.koszyk ? z.koszyk.id : (z.koszyk as number),
    depth: 0,
    overrideAccess: true,
  })

async function zamowienieStripe(): Promise<Order> {
  const zamowienie = await zamowienieGoscia(payload, { platnosc: { dostawca: 'testowy' } })
  const idSesji = `cs_test_porzadki_${zamowienie.id}`
  await payload.update({
    collection: 'transactions',
    where: { order: { equals: zamowienie.id } },
    data: { dostawca: 'stripe', idPlatnosci: idSesji },
    overrideAccess: true,
  })
  return payload.update({
    collection: 'orders',
    id: zamowienie.id,
    data: { platnosc: { dostawca: 'stripe', idPlatnosci: idSesji } },
    overrideAccess: true,
    depth: 0,
  })
}

describe('5. błąd po utworzeniu zamówienia', () => {
  it('błąd zajęcia koszyka: zamówienie wycofane, nie zostaje sierota', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload)
    const adapter = payload.db as unknown as SQLiteAdapter
    const oryginal = adapter.drizzle.update.bind(adapter.drizzle)
    vi.spyOn(adapter.drizzle, 'update').mockImplementation(((tabela: unknown) => {
      if (tabela === adapter.tables.carts) throw new Error('baza zablokowana')
      return oryginal(tabela as never)
    }) as never)
    const klucz = nowyKlucz()
    await expect(
      zloz(payload, daneZamowienia({ id: koszyk.id, sekret }), { klucz }),
    ).rejects.toThrow()
    const sieroty = await payload.find({
      collection: 'orders',
      where: { kluczIdempotencji: { equals: klucz } },
      depth: 0,
      overrideAccess: true,
    })
    expect(sieroty.docs).toHaveLength(0)
  })

  it('wycofanie: nieudane usunięcie zamówienia nie blokuje zwolnienia koszyka', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload)
    const tworzenie = payload.create.bind(payload)
    vi.spyOn(payload, 'create').mockImplementation(((a: { collection: string }) =>
      a.collection === 'transactions'
        ? Promise.reject(new Error('transakcja nie powstała'))
        : tworzenie(a as never)) as never)
    vi.spyOn(payload, 'delete').mockRejectedValue(new Error('usunięcie nie wyszło'))
    const klucz = nowyKlucz()
    await expect(
      zloz(payload, daneZamowienia({ id: koszyk.id, sekret }), { klucz }),
    ).rejects.toThrow()
    vi.restoreAllMocks()
    const wolny = await payload.findByID({ collection: 'carts', id: koszyk.id, depth: 0 })
    expect(wolny.purchasedAt ?? null).toBeNull()
    // Zamówienie, którego nie dało się usunąć, nie wisi jako „czeka na płatność”.
    const zostalo = await payload.find({
      collection: 'orders',
      where: { kluczIdempotencji: { equals: klucz } },
      depth: 0,
      overrideAccess: true,
    })
    expect(zostalo.docs.every((z) => z.status === 'anulowane')).toBe(true)
  })
})

describe('6. zamówienia online bez potwierdzenia po 25 h', () => {
  it('dostawca bez sprawdzania stanu: nie anuluje, tylko oznacza do wyjaśnienia', async () => {
    const zamowienie = await zamowienieGoscia(payload, { platnosc: { dostawca: 'testowy' } })
    await sprawdzNieoplaconeOnline(payload, Date.now())
    expect(await sprawyZamowienia(payload, zamowienie.id)).toHaveLength(0)

    await sprawdzNieoplaconeOnline(payload, PO_DOBIE())
    const po = await odczytaj(zamowienie.id)
    expect(po.status).toBe('oczekuje-na-platnosc')
    expect((await ostatniaSprawa(zamowienie.id))?.powod).toBe('brak-potwierdzenia')
  })

  it('sesja wygasła u dostawcy: anulowane, koszyk zwolniony, e-mail do klienta', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_x')
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', 'whsec_test_x')
    const zamowienie = await zamowienieStripe()
    const sprawdz = vi.spyOn(dostawcaStripe, 'sprawdzPlatnosc').mockResolvedValue('wygasla')
    const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    await sprawdzNieoplaconeOnline(payload, PO_DOBIE())
    expect(sprawdz).toHaveBeenCalledWith(zamowienie.platnosc?.idPlatnosci)
    const po = await odczytaj(zamowienie.id)
    expect(po.status).toBe('anulowane')
    expect(po.anulowanoAutomatycznieO).toBeTruthy()
    expect((await koszykZamowienia(po)).purchasedAt ?? null).toBeNull()
    expect(
      wysylka.mock.calls.some(
        ([w]) => w.to === po.customerEmail && String(w.subject).includes('anulowane'),
      ),
    ).toBe(true)
  })

  it('dostawca pokazuje płatność jako opłaconą: NIE opłaca, tylko oznacza do wyjaśnienia', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_x')
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', 'whsec_test_x')
    const zamowienie = await zamowienieStripe()
    vi.spyOn(dostawcaStripe, 'sprawdzPlatnosc').mockResolvedValue('oplacona')
    await sprawdzNieoplaconeOnline(payload, PO_DOBIE())
    const po = await odczytaj(zamowienie.id)
    expect(po.status).toBe('oczekuje-na-platnosc')
    expect((await ostatniaSprawa(zamowienie.id))?.powod).toBe('oplacona-u-dostawcy')
  })

  it('błąd sprawdzania u dostawcy: nie anuluje, oznacza do wyjaśnienia', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_x')
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', 'whsec_test_x')
    const zamowienie = await zamowienieStripe()
    vi.spyOn(dostawcaStripe, 'sprawdzPlatnosc').mockRejectedValue(new Error('sieć'))
    await sprawdzNieoplaconeOnline(payload, PO_DOBIE())
    const po = await odczytaj(zamowienie.id)
    expect(po.status).toBe('oczekuje-na-platnosc')
    expect((await ostatniaSprawa(zamowienie.id))?.powod).toBe('brak-potwierdzenia')
  })

  it('porządki uruchamiają sprawdzanie i dają się zaplanować okresowo w tle', async () => {
    const wynik = await wykonajPorzadki(payload, Date.now())
    expect(wynik).toHaveProperty('online')
    const zegar = zaplanujPorzadkiOkresowe(async () => payload)
    expect(zegar.hasRef()).toBe(false)
    clearInterval(zegar)
  })
})

describe('7. poczta', () => {
  it('SMTP ma limity czasu połączenia, powitania i gniazda', () => {
    vi.stubEnv('SMTP_HOST', 'smtp.example.test')
    const opcje = opcjeTransportuSmtp('smtp.example.test')
    expect(opcje.connectionTimeout).toBe(10_000)
    expect(opcje.greetingTimeout).toBe(10_000)
    expect(opcje.socketTimeout).toBe(10_000)
  })

  it('nieudany e-mail do klienta trafia do historii zamówienia', async () => {
    vi.spyOn(payload, 'sendEmail').mockRejectedValue(new Error('SMTP nie odpowiada'))
    const zamowienie = await zamowienieGoscia(payload)
    const po = await odczytaj(zamowienie.id)
    const wpis = po.historia?.find((w) => /nie wyszedł/.test(w.kto))
    expect(wpis).toBeDefined()
    expect(wpis?.zrodlo).toBe('system')
    // Bez danych klienta w historii.
    expect(wpis?.kto).not.toContain(zamowienie.customerEmail!)
  })
})

describe('9. wariant bez ceny', () => {
  const zadanie = (produkt: Record<string, unknown> | null, warn = vi.fn()) =>
    ({
      payload: {
        find: async () => ({
          docs: [{ id: 77, product: 5, options: [], priceInPLN: 1234, _status: 'published' }],
        }),
        findByID: async () => produkt,
        update: vi.fn(),
        logger: { warn, error: vi.fn(), info: vi.fn() },
      },
    }) as unknown as PayloadRequest

  it('przeliczenie ostrzega w logu z identyfikatorem wariantu i produktu', async () => {
    const warn = vi.fn()
    const req = zadanie({ id: 5, priceInPLN: null, _status: 'published' }, warn)
    expect(await przeliczWarianty(req, {})).toBe(0)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(warn.mock.calls[0])).toMatch(/77/)
    expect(JSON.stringify(warn.mock.calls[0])).toMatch(/5/)
  })

  it('zapis wariantu produktu bez ceny też ostrzega', async () => {
    const warn = vi.fn()
    const req = zadanie({ id: 5, priceInPLN: null, _status: 'published' }, warn)
    await ustawCeneWariantu({
      data: { product: 5, options: [] },
      originalDoc: { id: 77 },
      req,
    } as never)
    expect(warn).toHaveBeenCalledTimes(1)
  })
})

describe('10. numer zamówienia', () => {
  it('rok z czasu polskiego: 31 grudnia 23:30 UTC to już nowy rok w Warszawie', async () => {
    const req = { payload } as unknown as PayloadRequest
    // Serwer w UTC (typowy hosting): bez poprawki rok brany ze strefy serwera dawał W-2026.
    const strefa = process.env.TZ
    process.env.TZ = 'UTC'
    try {
      const numer = await nastepnyNumerZamowienia(req, new Date('2026-12-31T23:30:00Z'))
      expect(numer).toMatch(/^W-2027-\d{4}$/)
      const lipiec = await nastepnyNumerZamowienia(req, new Date('2026-07-01T12:00:00Z'))
      expect(lipiec).toMatch(/^W-2026-\d{4}$/)
    } finally {
      if (strefa === undefined) delete process.env.TZ
      else process.env.TZ = strefa
    }
  })
})

describe('12. pulpit przy dużej liczbie zamówień', () => {
  it('gdy limit obciął dane, pulpit o tym mówi', async () => {
    const pelne = await pobierzDanePulpitu(payload)
    expect(pelne.obcietoDane).toBe(false)
    // Opłacone zamówienia są w bazie po testach webhooków; limit 1 je obcina.
    const a = await zamowienieGoscia(payload)
    const b = await zamowienieGoscia(payload)
    for (const z of [a, b]) {
      await payload.update({
        collection: 'orders',
        id: z.id,
        data: { status: 'oplacone' },
        overrideAccess: true,
        context: { zamowienieZmianaSystemowa: true },
      })
    }
    const obciete = await pobierzDanePulpitu(payload, new Date(), 1)
    expect(obciete.obcietoDane).toBe(true)
  })
})
