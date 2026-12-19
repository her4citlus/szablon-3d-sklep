// @vitest-environment node
/**
 * Tryb przerwy (Ustawienia sklepu → Przerwa): reguła „czy przerwa trwa” (dzień powrotu w czasie
 * polskim wyłącza ją sam) i serwerowa odmowa zamówienia, gdy sprzedawca wstrzymał zamówienia.
 */
import { randomUUID } from 'crypto'
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  dzienWPolsce,
  dzisWPolsce,
  komunikatWstrzymania,
  stanUrlopu,
  urlopZUstawien,
  type SuroweUstawieniaUrlopu,
} from '@/lib/sklep/urlop'
import { NAGLOWEK_IDEMPOTENCJI } from '@/lib/zamowienie/schemat'
import { rest } from '../../helpers/rest'
import { daneZamowienia, koszykGoscia, payloadTestowy, zloz } from '../../helpers/zamowienia'

let payload: Payload

async function ustawUrlop(urlop: SuroweUstawieniaUrlopu) {
  await payload.updateGlobal({ slug: 'ustawienia-sklepu', data: { urlop }, overrideAccess: true })
}

/** Dzień „RRRR-MM-DD” przesunięty o `dni` od dziś (czas polski), jako data w polu panelu. */
function dzienOd(dni: number): string {
  return new Date(Date.now() + dni * 24 * 60 * 60 * 1000).toISOString()
}

beforeAll(async () => {
  payload = await payloadTestowy()
})

afterAll(async () => {
  await ustawUrlop({
    wlaczony: false,
    wstrzymajZamowienia: false,
    dataPowrotu: null,
    komunikat: null,
  })
})

describe('reguła przerwy', () => {
  it('wyłączony przełącznik = brak przerwy, niezależnie od reszty pól', () => {
    expect(urlopZUstawien({ wlaczony: false, wstrzymajZamowienia: true })).toBeNull()
    expect(urlopZUstawien(null)).toBeNull()
    expect(stanUrlopu(null, '2026-12-14')).toBeNull()
  })

  it('trwa do dnia przed powrotem; w dniu powrotu sama się wyłącza', () => {
    const urlop = urlopZUstawien({
      wlaczony: true,
      dataPowrotu: '2026-12-20T12:00:00.000Z',
      komunikat: '  Jestem na urlopie.  ',
      wstrzymajZamowienia: true,
    })
    expect(urlop).toEqual({
      powrot: '2026-12-20',
      komunikat: 'Jestem na urlopie.',
      bezZamowien: true,
    })
    const stan = stanUrlopu(urlop, '2026-12-19')
    expect(stan).toEqual({
      komunikat: 'Jestem na urlopie.',
      powrotOpis: '20 grudnia 2026',
      bezZamowien: true,
    })
    expect(stanUrlopu(urlop, '2026-12-20')).toBeNull()
    expect(stanUrlopu(urlop, '2027-01-02')).toBeNull()
    expect(komunikatWstrzymania(stan!)).toContain('do 20 grudnia 2026')
  })

  it('dzień liczony w czasie polskim (data zapisana o północy czasu polskiego)', () => {
    // Panel w przeglądarce w Polsce zapisuje 20.12 jako 19.12 23:00 UTC.
    expect(dzienWPolsce(new Date('2026-12-19T23:00:00.000Z'))).toBe('2026-12-20')
    expect(dzienWPolsce(new Date('2026-07-19T22:30:00.000Z'))).toBe('2026-07-20')
    expect(
      urlopZUstawien({ wlaczony: true, dataPowrotu: '2026-12-19T23:00:00.000Z' })?.powrot,
    ).toBe('2026-12-20')
  })

  it('bez daty powrotu trwa do wyłączenia; pusty komunikat dostaje tekst domyślny', () => {
    const stan = stanUrlopu(urlopZUstawien({ wlaczony: true, komunikat: '' }), '2030-01-01')
    expect(stan?.powrotOpis).toBeNull()
    expect(stan?.komunikat).toMatch(/przerw/i)
    expect(stan?.bezZamowien).toBe(false)
    expect(komunikatWstrzymania(stan!)).not.toMatch(/przerwę do/)
  })
})

describe('składanie zamówienia w czasie przerwy', () => {
  async function zlozGoscia() {
    const { koszyk, sekret } = await koszykGoscia(payload)
    return zloz(payload, daneZamowienia({ id: koszyk.id, sekret }))
  }

  it('„nie przyjmuj zamówień”: 400 z komunikatem, zamówienie nie powstaje', async () => {
    await ustawUrlop({ wlaczony: true, wstrzymajZamowienia: true, dataPowrotu: dzienOd(5) })
    vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    const przed = await payload.count({ collection: 'orders', overrideAccess: true })
    const wynik = await zlozGoscia()
    expect(wynik.status).toBe(400)
    expect(wynik.tresc.rodzaj).toBe('blad')
    if (wynik.tresc.rodzaj === 'blad') {
      expect(wynik.tresc.komunikat).toMatch(/nie przyjmuje zamówień/)
    }
    const po = await payload.count({ collection: 'orders', overrideAccess: true })
    expect(po.totalDocs).toBe(przed.totalDocs)
    vi.restoreAllMocks()
  })

  it('przez POST /api/zamowienie: 400 z tym samym komunikatem', async () => {
    await ustawUrlop({ wlaczony: true, wstrzymajZamowienia: true, dataPowrotu: null })
    const { koszyk, sekret } = await koszykGoscia(payload)
    const odp = await rest('POST', '/zamowienie', {
      body: daneZamowienia({ id: koszyk.id, sekret }),
      naglowki: {
        [NAGLOWEK_IDEMPOTENCJI]: randomUUID(),
        'x-forwarded-for': `10.77.${Math.floor(Math.random() * 250)}.9`,
      },
    })
    expect(odp.status).toBe(400)
    expect(String(odp.json.komunikat)).toMatch(/nie przyjmuje zamówień/)
  })

  it('przerwa bez wstrzymania zamówień: zamówienie przechodzi', async () => {
    await ustawUrlop({ wlaczony: true, wstrzymajZamowienia: false, dataPowrotu: dzienOd(5) })
    vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    expect((await zlozGoscia()).status).toBe(201)
    vi.restoreAllMocks()
  })

  it('po dniu powrotu blokada sama znika', async () => {
    await ustawUrlop({ wlaczony: true, wstrzymajZamowienia: true, dataPowrotu: dzienOd(-1) })
    expect(
      stanUrlopu(urlopZUstawien({ wlaczony: true, dataPowrotu: dzienOd(-1) }), dzisWPolsce()),
    ).toBeNull()
    vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    expect((await zlozGoscia()).status).toBe(201)
    vi.restoreAllMocks()
  })
})
