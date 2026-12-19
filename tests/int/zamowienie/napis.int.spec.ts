// @vitest-environment node
/**
 * Własny napis na wydruku w zamówieniu: cena z dopłatą liczona przez serwer z produktu, napis
 * sprawdzany regułami produktu, osobne pozycje koszyka dla różnych napisów i scalanie koszyka gościa.
 * Brelok Heks z zasiewu: 15,00 zł, napis do 10 znaków, dopłata 3,00 zł; paczkomat 16,99 zł.
 */
import { createLocalReq, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { scalanieKoszyka } from '@/collections/KoszykiNapis'
import type { Cart, Order } from '@/payload-types'
import {
  daneZamowienia,
  nowyKlient,
  payloadTestowy,
  wariantWazonu24,
  zloz,
} from '../../helpers/zamowienia'

let payload: Payload
let brelok: { produkt: number; wariant: number }

const CENA_BRELOKA = 1500
const DOPLATA = 300
const PACZKOMAT = 1699

type PozycjaKoszyka = { product: number; variant: number; quantity: number; napis?: string | null }

async function koszykGoscia(pozycje: PozycjaKoszyka[]): Promise<{ koszyk: Cart; sekret: string }> {
  const koszyk = await payload.create({
    collection: 'carts',
    data: { items: pozycje, currency: 'PLN' },
    overrideAccess: false,
    depth: 0,
  })
  const sekret = (koszyk as Cart & { secret?: string }).secret
  if (!sekret) throw new Error('Koszyk gościa nie dostał sekretu.')
  return { koszyk, sekret }
}

const zNapisem = (napis: string | null, quantity = 1): PozycjaKoszyka => ({
  product: brelok.produkt,
  variant: brelok.wariant,
  quantity,
  ...(napis === null ? {} : { napis }),
})

async function zamowienieZ(id: number | string): Promise<Order> {
  return payload.findByID({ collection: 'orders', id, depth: 0, overrideAccess: true })
}

async function ustawWymagany(wymagany: boolean): Promise<void> {
  await payload.update({
    collection: 'products',
    id: brelok.produkt,
    data: { wlasnyNapis: { wlaczony: true, limitZnakow: 10, doplataGrosze: DOPLATA, wymagany } },
    overrideAccess: true,
    depth: 0,
  })
}

beforeAll(async () => {
  payload = await payloadTestowy()
  const produkty = await payload.find({
    collection: 'products',
    where: { slug: { equals: 'brelok-hex' } },
    limit: 1,
    depth: 0,
  })
  const produkt = produkty.docs[0]
  if (!produkt) throw new Error('Brak produktu brelok-hex w bazie testowej (pnpm seed).')
  expect(produkt.wlasnyNapis).toMatchObject({
    wlaczony: true,
    limitZnakow: 10,
    doplataGrosze: DOPLATA,
  })
  const warianty = await payload.find({
    collection: 'variants',
    where: { product: { equals: produkt.id } },
    limit: 1,
    depth: 0,
  })
  const wariant = warianty.docs[0]
  if (!wariant) throw new Error('Brelok nie ma wariantów w bazie testowej.')
  brelok = { produkt: produkt.id, wariant: wariant.id }
})

afterAll(async () => {
  await ustawWymagany(false)
})

describe('POST /api/zamowienie — własny napis', () => {
  it('brelok z napisem „ALA”: cena z dopłatą z produktu, napis i dopłata w pozycji zamówienia', async () => {
    const { koszyk, sekret } = await koszykGoscia([zNapisem('  ALA ')])
    const wynik = await zloz(payload, daneZamowienia({ id: koszyk.id, sekret }))
    expect(wynik.status).toBe(201)
    if (wynik.tresc.rodzaj !== 'instrukcja') throw new Error(JSON.stringify(wynik.tresc))
    expect(wynik.tresc.instrukcja.kwotaGrosze).toBe(CENA_BRELOKA + DOPLATA + PACZKOMAT)

    const dok = await zamowienieZ(wynik.tresc.zamowienie.id)
    expect(dok.kwotaPozycji).toBe(CENA_BRELOKA + DOPLATA)
    expect(dok.amount).toBe(CENA_BRELOKA + DOPLATA + PACZKOMAT)
    expect(dok.items?.[0]).toMatchObject({
      nazwa: 'Brelok Heks',
      napis: 'ALA',
      doplataNapisu: DOPLATA,
      cenaJednostkowa: CENA_BRELOKA + DOPLATA,
      wartosc: CENA_BRELOKA + DOPLATA,
    })
  })

  it('ten sam brelok z napisami „ALA” i „OLA” to dwie pozycje; bez napisu — bez dopłaty', async () => {
    const { koszyk, sekret } = await koszykGoscia([
      zNapisem('ALA'),
      zNapisem('OLA', 2),
      zNapisem(null),
    ])
    const wynik = await zloz(payload, daneZamowienia({ id: koszyk.id, sekret }))
    if (wynik.tresc.rodzaj !== 'instrukcja') throw new Error(JSON.stringify(wynik.tresc))
    const dok = await zamowienieZ(wynik.tresc.zamowienie.id)
    expect(dok.items?.map((p) => [p.napis ?? null, p.quantity, p.wartosc])).toEqual([
      ['ALA', 1, 1800],
      ['OLA', 2, 3600],
      [null, 1, 1500],
    ])
    expect(dok.items?.[2]?.doplataNapisu ?? null).toBeNull()
    expect(dok.kwotaPozycji).toBe(6900)
  })

  it('dopłata i ceny podane przez klienta (w koszyku i w żądaniu) nie zmieniają kwoty', async () => {
    const { koszyk, sekret } = await koszykGoscia([
      { ...zNapisem('ALA'), doplataNapisu: 0, cenaJednostkowa: 1 } as PozycjaKoszyka,
    ])
    await payload.update({
      collection: 'carts',
      id: koszyk.id,
      data: { subtotal: 1 },
      overrideAccess: false,
      context: { cartSecret: sekret },
    })
    const wynik = await zloz(payload, {
      ...daneZamowienia({ id: koszyk.id, sekret }),
      doplataNapisu: 0,
      items: [{ napis: 'ALA', doplataNapisu: 0, cenaJednostkowa: 1 }],
      kwota: 1,
    })
    if (wynik.tresc.rodzaj !== 'instrukcja') throw new Error(JSON.stringify(wynik.tresc))
    const dok = await zamowienieZ(wynik.tresc.zamowienie.id)
    expect(dok.items?.[0]).toMatchObject({ doplataNapisu: DOPLATA, cenaJednostkowa: 1800 })
    expect(dok.amount).toBe(CENA_BRELOKA + DOPLATA + PACZKOMAT)
  })

  it('za długi napis (11 znaków przy limicie 10) → 400, bez zamówienia', async () => {
    const { koszyk, sekret } = await koszykGoscia([zNapisem('ABCDEFGHIJK')])
    const wynik = await zloz(payload, daneZamowienia({ id: koszyk.id, sekret }))
    expect(wynik.status).toBe(400)
    expect(wynik.tresc).toMatchObject({ rodzaj: 'blad' })
    if (wynik.tresc.rodzaj === 'blad') expect(wynik.tresc.komunikat).toContain('10 znaków')
    const poProbie = await payload.findByID({ collection: 'carts', id: koszyk.id, depth: 0 })
    expect(poProbie.purchasedAt ?? null).toBeNull()
  })

  it('napis dla produktu bez tej opcji → 400', async () => {
    const wazon = await wariantWazonu24(payload)
    const { koszyk, sekret } = await koszykGoscia([
      { product: wazon.produkt, variant: wazon.wariant, quantity: 1, napis: 'ALA' },
    ])
    const wynik = await zloz(payload, daneZamowienia({ id: koszyk.id, sekret }))
    expect(wynik.status).toBe(400)
    if (wynik.tresc.rodzaj === 'blad') expect(wynik.tresc.komunikat).toContain('nie ma opcji')
  })

  it('brak wymaganego napisu → 400; z napisem zamówienie przechodzi', async () => {
    await ustawWymagany(true)
    try {
      const bez = await koszykGoscia([zNapisem(null)])
      const wynik = await zloz(payload, daneZamowienia({ id: bez.koszyk.id, sekret: bez.sekret }))
      expect(wynik.status).toBe(400)
      if (wynik.tresc.rodzaj === 'blad') expect(wynik.tresc.komunikat).toContain('Wpisz napis')

      const z = await koszykGoscia([zNapisem('ALA')])
      const zNap = await zloz(payload, daneZamowienia({ id: z.koszyk.id, sekret: z.sekret }))
      expect(zNap.status).toBe(201)
    } finally {
      await ustawWymagany(false)
    }
  })

  it('koszyk odrzuca napis z końcem wiersza i dłuższy niż 40 znaków', async () => {
    await expect(koszykGoscia([zNapisem('ALA\nOLA')])).rejects.toThrow()
    await expect(koszykGoscia([zNapisem('A'.repeat(41))])).rejects.toThrow()
  })
})

describe('scalanie koszyka gościa z koszykiem konta', () => {
  it('pozycje z różnymi napisami zostają osobno, ten sam napis sumuje sztuki', async () => {
    const klient = await nowyKlient(payload, 'napis')
    const docelowy = await payload.create({
      collection: 'carts',
      data: { items: [zNapisem('ALA')], currency: 'PLN', customer: klient.id },
      overrideAccess: false,
      user: klient,
      depth: 0,
    })
    const { koszyk: gosc, sekret } = await koszykGoscia([zNapisem('ALA'), zNapisem('OLA')])

    const req = await createLocalReq({ user: klient }, payload)
    req.routeParams = { id: docelowy.id }
    req.data = { sourceCartID: gosc.id, sourceSecret: sekret }
    const odpowiedz = await scalanieKoszyka.handler(req)
    expect(odpowiedz.status).toBe(200)

    const po = await payload.findByID({ collection: 'carts', id: docelowy.id, depth: 0 })
    expect(po.items?.map((p) => [p.napis ?? null, p.quantity])).toEqual([
      ['ALA', 2],
      ['OLA', 1],
    ])
    const usuniety = await payload.findByID({
      collection: 'carts',
      id: gosc.id,
      depth: 0,
      disableErrors: true,
    })
    expect(usuniety).toBeNull()
  })

  it('zły sekret koszyka gościa → 404, a cudzy koszyk docelowy jest niedostępny', async () => {
    const klient = await nowyKlient(payload, 'napis-obcy')
    const wlasciciel = await nowyKlient(payload, 'napis-wlasciciel')
    const cudzy = await payload.create({
      collection: 'carts',
      data: { items: [zNapisem('ALA')], currency: 'PLN', customer: wlasciciel.id },
      overrideAccess: false,
      user: wlasciciel,
      depth: 0,
    })
    const { koszyk: gosc, sekret } = await koszykGoscia([zNapisem('OLA')])
    const req = await createLocalReq({ user: klient }, payload)

    req.routeParams = { id: cudzy.id }
    req.data = { sourceCartID: gosc.id, sourceSecret: 'a'.repeat(40) }
    expect((await scalanieKoszyka.handler(req)).status).toBe(404)

    req.data = { sourceCartID: gosc.id, sourceSecret: sekret }
    expect((await scalanieKoszyka.handler(req)).status).toBe(404)
    const nietkniety = await payload.findByID({ collection: 'carts', id: cudzy.id, depth: 0 })
    expect(nietkniety.items).toHaveLength(1)
  })
})
