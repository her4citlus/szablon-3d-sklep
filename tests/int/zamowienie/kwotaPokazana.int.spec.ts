// @vitest-environment node
/**
 * Kwota z podsumowania klienta (`kwotaPokazana`) a wycena serwera: przy różnicy zamówienie nie
 * powstaje, koszyk zostaje wolny, a klient dostaje nową kwotę do potwierdzenia.
 */
import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { kwotaDoPorownania } from '@/components/sklep/zamowienie/kodWFormularzu'
import { schematZamowienia } from '@/lib/zamowienie/schemat'
import { zdanieOZmianieKwoty } from '@/lib/zamowienie/skladanie'

import { daneZamowienia, koszykGoscia, payloadTestowy, zloz } from '../../helpers/zamowienia'

/** Wazon 24 cm (11 900 gr) + paczkomat (1 699 gr) — jak w `skladanie.int.spec.ts`. */
const KWOTA_SERWERA = 13599

let payload: Payload

beforeAll(async () => {
  payload = await payloadTestowy()
})

const liczbaZamowienKoszyka = async (idKoszyka: number | string) =>
  (
    await payload.find({
      collection: 'orders',
      where: { koszyk: { equals: idKoszyka } },
      depth: 0,
      limit: 1,
    })
  ).totalDocs

describe('POST /api/zamowienie — kwota pokazana klientowi', () => {
  it('ta sama kwota co na serwerze: zamówienie powstaje', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload)
    const wynik = await zloz(payload, {
      ...daneZamowienia({ id: koszyk.id, sekret }),
      kwotaPokazana: KWOTA_SERWERA,
    })
    expect(wynik.status).toBe(201)
    expect(wynik.tresc.rodzaj).toBe('instrukcja')
  })

  it('inna kwota: 409, brak zamówienia, koszyk niezamówiony, komunikat z nową kwotą', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload)
    const wynik = await zloz(payload, {
      ...daneZamowienia({ id: koszyk.id, sekret }),
      kwotaPokazana: KWOTA_SERWERA - 1000,
    })

    expect(wynik.status).toBe(409)
    expect(wynik.tresc.rodzaj).toBe('bledy')
    if (wynik.tresc.rodzaj !== 'bledy') return
    expect(wynik.tresc.bledy.kwotaPokazana).toBe(zdanieOZmianieKwoty(KWOTA_SERWERA))
    expect(wynik.tresc.komunikat).toContain('135,99')
    expect(wynik.tresc.komunikat).toContain('nie zostało złożone')

    expect(await liczbaZamowienKoszyka(koszyk.id)).toBe(0)
    const poProbie = await payload.findByID({ collection: 'carts', id: koszyk.id, depth: 0 })
    expect(poProbie.purchasedAt ?? null).toBeNull()

    // Klient potwierdza nową kwotę (nowa próba, nowy klucz): zamówienie powstaje.
    const ponownie = await zloz(payload, {
      ...daneZamowienia({ id: koszyk.id, sekret }),
      kwotaPokazana: KWOTA_SERWERA,
    })
    expect(ponownie.status).toBe(201)
  })

  it('bez kwoty pokazanej (starsza strona): serwer przyjmuje swoją wycenę', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload)
    const wynik = await zloz(payload, daneZamowienia({ id: koszyk.id, sekret }))
    expect(wynik.status).toBe(201)
  })

  it('schemat odrzuca kwotę ujemną, ułamkową i tekst', () => {
    for (const zla of [-1, 10.5, '13599']) {
      const wynik = schematZamowienia.safeParse({
        ...daneZamowienia({ id: 1 }),
        kwotaPokazana: zla,
      })
      expect(wynik.success).toBe(false)
    }
  })
})

describe('kwotaDoPorownania (formularz)', () => {
  it('suma pozycji i dostawy z podsumowania; bez dostawy nic', () => {
    expect(kwotaDoPorownania(11900, { cenaGrosze: 1699 })).toEqual({ kwotaPokazana: 13599 })
    expect(kwotaDoPorownania(11900, { cenaGrosze: 0 })).toEqual({ kwotaPokazana: 11900 })
    expect(kwotaDoPorownania(11900, null)).toEqual({})
  })
})
