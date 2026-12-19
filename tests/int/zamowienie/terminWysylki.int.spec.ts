// @vitest-environment node
/**
 * Termin wysyłki w zamówieniu: serwer liczy go przy składaniu z kolejki druku i „Ile rzeczy
 * drukujesz dziennie”, zapisuje w zamówieniu (panel) i podaje w e-mailu. Bez ustawienia — brak.
 */
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { planWysylkiZBazy, sztukDoDruku } from '@/lib/sklep/kolejkaDruku'
import { przewidywanaWysylka } from '@/lib/sklep/terminWysylki'
import { linieTerminu } from '@/lib/zamowienie/poczta'
import {
  administrator,
  daneZamowienia,
  koszykGoscia,
  payloadTestowy,
  zloz,
} from '../../helpers/zamowienia'

let payload: Payload
const SZTUK = 6

const ustawDziennie = (drukDziennie: number | null) =>
  payload.updateGlobal({
    slug: 'ustawienia-sklepu',
    data: { tresci: { drukDziennie } },
    overrideAccess: true,
    context: { disableRevalidate: true },
  })

beforeAll(async () => {
  payload = await payloadTestowy()
})

afterAll(async () => {
  await ustawDziennie(null)
})

describe('termin wysyłki przy składaniu zamówienia', () => {
  it('bez „Ile rzeczy drukujesz dziennie” zamówienie nie ma terminu, a plan jest wyłączony', async () => {
    await ustawDziennie(null)
    expect(await planWysylkiZBazy(payload)).toBeNull()
    const { koszyk, sekret } = await koszykGoscia(payload)
    const wynik = await zloz(payload, daneZamowienia({ id: koszyk.id, sekret }))
    if (wynik.tresc.rodzaj !== 'instrukcja') throw new Error(JSON.stringify(wynik.tresc))
    const dok = await payload.findByID({
      collection: 'orders',
      id: wynik.tresc.zamowienie.id,
      depth: 0,
    })
    expect(dok.przewidywanaWysylka ?? null).toBeNull()
  })

  it('z ustawieniem: termin z kolejki i liczby sztuk zapisany w zamówieniu i w e-mailu', async () => {
    await ustawDziennie(1)
    const plan = await planWysylkiZBazy(payload)
    expect(plan).not.toBeNull()
    if (!plan) return
    const kolejkaPrzed = await sztukDoDruku(payload)
    expect(plan.sztukWKolejce).toBe(kolejkaPrzed)

    const wyslane = vi.spyOn(payload, 'sendEmail')
    const { koszyk, sekret } = await koszykGoscia(payload, SZTUK)
    const wynik = await zloz(payload, daneZamowienia({ id: koszyk.id, sekret }))
    if (wynik.tresc.rodzaj !== 'instrukcja') throw new Error(JSON.stringify(wynik.tresc))
    const dok = await payload.findByID({
      collection: 'orders',
      id: wynik.tresc.zamowienie.id,
      depth: 0,
    })

    // Więcej sztuk niż „od” dni przy 1 dziennie: dłużej niż dla jednej sztuki, jak w formularzu.
    expect(plan.odDni).toBeLessThan(SZTUK)
    expect(dok.przewidywanaWysylka).toBe(przewidywanaWysylka(plan, SZTUK))
    expect(dok.przewidywanaWysylka! > przewidywanaWysylka(plan, 1)).toBe(true)

    // Nieopłacone zamówienie nie wchodzi do kolejki druku.
    expect(await sztukDoDruku(payload)).toBe(kolejkaPrzed)

    const doKlienta = wyslane.mock.calls
      .map(([wiadomosc]) => wiadomosc as { to?: string; text?: string })
      .find((w) => w.to === dok.customerEmail && w.text?.includes(dok.numer ?? '-'))
    expect(doKlienta?.text).toContain('Przewidywana wysyłka: około ')
    expect(doKlienta?.text).toContain('jeśli wpłata dotrze dziś')
    wyslane.mockRestore()
  })

  it('pole terminu nie da się zmienić przez API (tylko serwer przy składaniu)', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload)
    const wynik = await zloz(payload, daneZamowienia({ id: koszyk.id, sekret }))
    if (wynik.tresc.rodzaj !== 'instrukcja') throw new Error(JSON.stringify(wynik.tresc))
    const id = wynik.tresc.zamowienie.id
    const przed = await payload.findByID({ collection: 'orders', id, depth: 0 })
    await payload.update({
      collection: 'orders',
      id,
      data: { przewidywanaWysylka: '2000-01-01' },
      overrideAccess: false,
      user: await administrator(payload),
      depth: 0,
    })
    const po = await payload.findByID({ collection: 'orders', id, depth: 0 })
    expect(po.przewidywanaWysylka).toBe(przed.przewidywanaWysylka)
  })
})

describe('linieTerminu (e-mail i panel)', () => {
  const zamowienie = { przewidywanaWysylka: '2026-12-17', createdAt: '2026-12-14T10:00:00.000Z' }

  it('płatność online i przelew', () => {
    expect(linieTerminu(zamowienie, false)).toEqual([
      'Przewidywana wysyłka: około czwartku 17 grudnia.',
    ])
    expect(linieTerminu(zamowienie, true)).toEqual([
      'Przewidywana wysyłka: około czwartku 17 grudnia, jeśli wpłata dotrze dziś.',
    ])
  })

  it('brak albo zły zapis terminu — bez linii', () => {
    expect(linieTerminu({ ...zamowienie, przewidywanaWysylka: null }, false)).toEqual([])
    expect(linieTerminu({ ...zamowienie, przewidywanaWysylka: 'jutro' }, false)).toEqual([])
  })
})
