// @vitest-environment node
/**
 * Stan szpul na bazie testowej: odejmowanie przy „W druku” (przycisk panelu), jednorazowość,
 * brak ujemnych stanów, automatyczny „chwilowo brak” i jego zdejmowanie, puste pola bez zmian,
 * błąd odejmowania nie blokuje zmiany stanu, pola stanu niewidoczne publicznie.
 */
import type { Payload } from 'payload'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { zapytajProdukt, zapytajSlownikOpcji } from '@/lib/sklep/zapytania'
import { odejmijFilamentZamowienia } from '@/lib/szpule/odejmowanie'
import { wykonajPrzejscie } from '@/panel/zamowienie/przejscie'
import type { Order, User, VariantOption } from '@/payload-types'
import { rest } from '../../helpers/rest'
import {
  administrator,
  payloadTestowy,
  wariantWazonu24,
  zamowienieGoscia,
} from '../../helpers/zamowienia'

/** Waga wazonu w danych pokazowych (dane/sklep.json). */
const WAGA_WAZONU = 95

let payload: Payload
let admin: User
let kolorId: number
let stanPoczatkowy: VariantOption

const POLA_STANU = ['zostaloG', 'ostrzegajPonizejG', 'samOznaczBrak', 'brakAutomatyczny']

const kolor = (): Promise<VariantOption> =>
  payload.findByID({ collection: 'variantOptions', id: kolorId, depth: 0, overrideAccess: true })

const ustawKolor = (data: Partial<VariantOption>, recznie = true) =>
  payload.update({
    collection: 'variantOptions',
    id: kolorId,
    data,
    depth: 0,
    ...(recznie ? { overrideAccess: false, user: admin } : { overrideAccess: true }),
  })

const przejdz = (z: Order, na: 'oplacone' | 'w-druku' | 'anulowane' | 'wyslane') =>
  wykonajPrzejscie(payload, { zamowienieId: z.id, na, administrator: admin })

async function zamowienieWDruku(): Promise<Order> {
  const z = await zamowienieGoscia(payload)
  expect((await przejdz(z, 'oplacone')).ok).toBe(true)
  expect((await przejdz(z, 'w-druku')).ok).toBe(true)
  return payload.findByID({ collection: 'orders', id: z.id, depth: 0, overrideAccess: true })
}

beforeAll(async () => {
  payload = await payloadTestowy()
  admin = await administrator(payload)
  const { wariant } = await wariantWazonu24(payload)
  const w = await payload.findByID({ collection: 'variants', id: wariant, depth: 0 })
  const slownik = await zapytajSlownikOpcji(payload)
  const opcja = w.options
    .map((o) => slownik.opcje.get(typeof o === 'number' ? o : o.id))
    .find((o) => o?.hex)
  if (!opcja) throw new Error('Wariant wazonu bez koloru.')
  kolorId = opcja.id
  stanPoczatkowy = await kolor()
})

afterEach(() => {
  vi.restoreAllMocks()
})

afterAll(async () => {
  // Inne pliki testów zamawiają ten sam wariant — kolor wraca do stanu z zasiewu.
  await payload.update({
    collection: 'variantOptions',
    id: kolorId,
    data: {
      zostaloG: null,
      ostrzegajPonizejG: stanPoczatkowy.ostrzegajPonizejG ?? null,
      samOznaczBrak: false,
      chwilowoBrak: false,
    },
    depth: 0,
    overrideAccess: false,
    user: admin,
  })
})

describe('odejmowanie przy „W druku”', () => {
  it('odejmuje wagę produktu × sztuki od stanu koloru i zapisuje znacznik w zamówieniu', async () => {
    await ustawKolor({ zostaloG: 1000, samOznaczBrak: false, chwilowoBrak: false })
    const z = await zamowienieWDruku()
    expect((await kolor()).zostaloG).toBe(1000 - WAGA_WAZONU)
    expect(z.zuzycieFilamentu?.odjetoO).toBeTruthy()
    expect(z.zuzycieFilamentu?.szczegoly).toContain(`−${WAGA_WAZONU} g`)
  })

  it('drugie wywołanie, anulowanie i ponowny zapis nie zmieniają stanu', async () => {
    await ustawKolor({ zostaloG: 1000 })
    const z = await zamowienieWDruku()
    expect((await kolor()).zostaloG).toBe(1000 - WAGA_WAZONU)

    await odejmijFilamentZamowienia(payload, z)
    await payload.update({
      collection: 'orders',
      id: z.id,
      data: { notatkaWewnetrzna: 'ponowny zapis' },
      overrideAccess: false,
      user: admin,
    })
    // Anulowanie po rozpoczęciu druku nie oddaje filamentu.
    expect((await przejdz(z, 'anulowane')).ok).toBe(true)
    expect((await kolor()).zostaloG).toBe(1000 - WAGA_WAZONU)
  })

  it('stan nie schodzi poniżej zera', async () => {
    await ustawKolor({ zostaloG: 30, samOznaczBrak: false, chwilowoBrak: false })
    await zamowienieWDruku()
    expect((await kolor()).zostaloG).toBe(0)
  })

  it('puste pole stanu: nic się nie zmienia, zamówienie bez znacznika', async () => {
    await ustawKolor({ zostaloG: null, samOznaczBrak: true, chwilowoBrak: false })
    const z = await zamowienieWDruku()
    const po = await kolor()
    expect(po.zostaloG ?? null).toBeNull()
    expect(po.chwilowoBrak).toBe(false)
    expect(z.zuzycieFilamentu?.odjetoO ?? null).toBeNull()
  })

  it('błąd odejmowania nie blokuje zmiany stanu zamówienia (log i dalej)', async () => {
    await ustawKolor({ zostaloG: 1000 })
    const z = await zamowienieGoscia(payload)
    expect((await przejdz(z, 'oplacone')).ok).toBe(true)
    const log = vi.spyOn(payload.logger, 'error')
    const find = payload.find.bind(payload)
    vi.spyOn(payload, 'find').mockImplementation((async (args: { collection: string }) => {
      if (args.collection === 'variantTypes') throw new Error('awaria bazy (test)')
      return find(args as never)
    }) as never)

    const wynik = await przejdz(z, 'w-druku')
    expect(wynik.ok).toBe(true)
    expect(
      (await payload.findByID({ collection: 'orders', id: z.id, depth: 0, overrideAccess: true }))
        .status,
    ).toBe('w-druku')
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ msg: expect.stringContaining('nie udało się odjąć filamentu') }),
    )
    vi.restoreAllMocks()
    expect((await kolor()).zostaloG).toBe(1000)
  })
})

describe('automatyczny „chwilowo brak”', () => {
  it('kończący się filament sam oznacza kolor; witryna widzi go jako niedostępny', async () => {
    await ustawKolor({ zostaloG: 100, samOznaczBrak: true, chwilowoBrak: false })
    await zamowienieWDruku()
    const po = await kolor()
    expect(po.zostaloG).toBe(100 - WAGA_WAZONU)
    expect(po.chwilowoBrak).toBe(true)
    expect(po.brakAutomatyczny).toBe(true)

    const produkt = await zapytajProdukt(payload, 'wazon-spirala')
    const naWitrynie = produkt?.kolory.find((k) => k.nazwa === po.label)
    expect(naWitrynie?.dostepny).toBe(false)
  })

  it('uzupełnienie powyżej progu zdejmuje znacznik ustawiony przez sklep', async () => {
    await ustawKolor({ zostaloG: 1000, samOznaczBrak: true, chwilowoBrak: false })
    // Ręczne wpisanie zera też uruchamia automatyczny znacznik.
    await ustawKolor({ zostaloG: 0 })
    expect((await kolor()).brakAutomatyczny).toBe(true)
    await ustawKolor({ zostaloG: 150 })
    expect((await kolor()).chwilowoBrak).toBe(true)
    await ustawKolor({ zostaloG: 1000 })
    const po = await kolor()
    expect(po.chwilowoBrak).toBe(false)
    expect(po.brakAutomatyczny).toBe(false)
  })

  it('ręcznego „chwilowo brak” uzupełnienie nie zdejmuje', async () => {
    await ustawKolor({ zostaloG: 1000, samOznaczBrak: true, chwilowoBrak: false })
    await ustawKolor({ chwilowoBrak: true })
    await ustawKolor({ zostaloG: 5000 })
    const po = await kolor()
    expect(po.chwilowoBrak).toBe(true)
    expect(po.brakAutomatyczny).toBe(false)
    await ustawKolor({ chwilowoBrak: false })
  })

  it('wyłączony przełącznik: brak filamentu nie oznacza koloru', async () => {
    await ustawKolor({ zostaloG: 0, samOznaczBrak: false, chwilowoBrak: false })
    expect((await kolor()).chwilowoBrak).toBe(false)
  })
})

describe('pola stanu szpul poza panelem', () => {
  it('publiczne API i dane witryny nie zawierają pól stanu', async () => {
    await ustawKolor({ zostaloG: 777, samOznaczBrak: true, chwilowoBrak: false })

    const pojedynczy = await rest('GET', `/variantOptions/${kolorId}`)
    expect(pojedynczy.status).toBe(200)
    const lista = await rest('GET', '/variantOptions?limit=100')
    const produkt = await zapytajProdukt(payload, 'wazon-spirala')
    const slownik = await zapytajSlownikOpcji(payload)
    const zapytanieWariantow = await rest('GET', '/variants?depth=2&limit=5')

    const teksty = [
      JSON.stringify(pojedynczy.json),
      JSON.stringify(lista.json),
      JSON.stringify(produkt),
      JSON.stringify([...slownik.opcje.values()]),
      JSON.stringify(zapytanieWariantow.json),
    ]
    for (const tekst of teksty) {
      for (const pole of POLA_STANU) expect(tekst).not.toContain(pole)
    }
  })

  it('klient nie zmieni stanu szpul przez REST', async () => {
    const odp = await rest('PATCH', `/variantOptions/${kolorId}`, { body: { zostaloG: 1 } })
    expect([401, 403]).toContain(odp.status)
    expect((await kolor()).zostaloG).toBe(777)
  })

  it('zamówienie klienta nie pokazuje znacznika zużycia filamentu', async () => {
    const z = await zamowienieGoscia(payload)
    const odp = await rest('GET', `/orders/${z.id}`)
    expect(JSON.stringify(odp.json)).not.toContain('zuzycieFilamentu')
  })
})
