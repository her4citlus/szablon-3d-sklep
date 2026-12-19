// @vitest-environment node
/**
 * Webhook płatności: podpis, kwota i waluta, jednorazowe przejście stanu (powtórka, równoległość),
 * dostępność dostawców zależnie od środowiska i kluczy.
 */
import Stripe from 'stripe'
import type { Payload, PayloadRequest } from 'payload'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { listaDostawcow } from '@/lib/zamowienie/zapytania'
import { endpointBramkiTestowej, endpointZaplatyTestowej } from '@/platnosci/bramkaTestowa'
import { podpiszHmac } from '@/platnosci/podpis'
import { znajdzDostawce } from '@/platnosci/rejestr'
import { NAGLOWEK_PODPISU_TESTOWEGO, podpisaneZdarzenieTestowe } from '@/platnosci/testowy'
import { obsluzWebhook } from '@/platnosci/webhook'
import type { Order, Transaction } from '@/payload-types'
import { payloadTestowy, zamowienieGoscia } from '../../helpers/zamowienia'

let payload: Payload

beforeAll(async () => {
  payload = await payloadTestowy()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

async function zamowienieTestowe(): Promise<{ zamowienie: Order; transakcja: Transaction }> {
  const zamowienie = await zamowienieGoscia(payload, { platnosc: { dostawca: 'testowy' } })
  const transakcje = await payload.find({
    collection: 'transactions',
    where: { order: { equals: zamowienie.id } },
    depth: 0,
  })
  const transakcja = transakcje.docs[0]
  if (!transakcja?.idPlatnosci) throw new Error('Brak transakcji z idPlatnosci')
  return { zamowienie, transakcja }
}

const naglowki = (podpis?: string) =>
  new Headers(podpis ? { [NAGLOWEK_PODPISU_TESTOWEGO]: podpis } : {})

const idKoszyka = (w: Transaction['cart']): number =>
  typeof w === 'object' && w ? w.id : (w as number)

const status = async (id: Order['id']) =>
  (await payload.findByID({ collection: 'orders', id, depth: 0 })).status

describe('webhook dostawcy testowego', () => {
  it('zamówienie z dostawcą testowym przekierowuje na bramkę testową', async () => {
    const { zamowienie, transakcja } = await zamowienieTestowe()
    expect(transakcja.adresPlatnosci).toMatch(/\/api\/platnosci\/testowy\/bramka\?platnosc=test_/)
    expect(zamowienie.status).toBe('oczekuje-na-platnosc')
  })

  it('bez podpisu, ze złym podpisem i z podpisem innym sekretem — 400, zamówienie nieopłacone', async () => {
    const { zamowienie, transakcja } = await zamowienieTestowe()
    const { cialo } = podpisaneZdarzenieTestowe({
      typ: 'platnosc.oplacona',
      idPlatnosci: transakcja.idPlatnosci!,
      kwotaGrosze: 13599,
      waluta: 'PLN',
    })
    expect((await obsluzWebhook(payload, 'testowy', cialo, naglowki())).status).toBe(400)
    expect(
      (await obsluzWebhook(payload, 'testowy', cialo, naglowki('t=1,v1=' + 'a'.repeat(64)))).status,
    ).toBe(400)
    const obcy = podpiszHmac('inny-sekret-co-najmniej-16-znakow', cialo)
    expect((await obsluzWebhook(payload, 'testowy', cialo, naglowki(obcy))).status).toBe(400)
    // Stary podpis (powtórka sprzed > 5 minut) też odpada.
    const stary = podpiszHmac(
      process.env.PLATNOSCI_TESTOWE_SEKRET!,
      cialo,
      Math.floor(Date.now() / 1000) - 3600,
    )
    expect((await obsluzWebhook(payload, 'testowy', cialo, naglowki(stary))).status).toBe(400)
    // Zmienione ciało przy dobrym podpisie oryginału.
    const dobry = podpiszHmac(process.env.PLATNOSCI_TESTOWE_SEKRET!, cialo)
    const podmienione = cialo.replace('13599', '13598')
    expect((await obsluzWebhook(payload, 'testowy', podmienione, naglowki(dobry))).status).toBe(400)
    expect(await status(zamowienie.id)).toBe('oczekuje-na-platnosc')
  })

  it('poprawny podpis, ale inna kwota albo waluta — 409, zamówienie nieopłacone', async () => {
    const { zamowienie, transakcja } = await zamowienieTestowe()
    for (const [kwotaGrosze, waluta] of [
      [1, 'PLN'],
      [13600, 'PLN'],
      [13599, 'EUR'],
    ] as const) {
      const { cialo, naglowek } = podpisaneZdarzenieTestowe({
        typ: 'platnosc.oplacona',
        idPlatnosci: transakcja.idPlatnosci!,
        kwotaGrosze,
        waluta,
      })
      expect((await obsluzWebhook(payload, 'testowy', cialo, naglowki(naglowek))).status).toBe(409)
    }
    expect(await status(zamowienie.id)).toBe('oczekuje-na-platnosc')
  })

  it('nieznana płatność — 404', async () => {
    const { cialo, naglowek } = podpisaneZdarzenieTestowe({
      typ: 'platnosc.oplacona',
      idPlatnosci: 'test_00000000-0000-0000-0000-000000000000',
      kwotaGrosze: 13599,
      waluta: 'PLN',
    })
    expect((await obsluzWebhook(payload, 'testowy', cialo, naglowki(naglowek))).status).toBe(404)
  })

  it('poprawny webhook opłaca zamówienie; powtórzony niczego już nie zmienia', async () => {
    const { zamowienie, transakcja } = await zamowienieTestowe()
    const { cialo, naglowek } = podpisaneZdarzenieTestowe({
      typ: 'platnosc.oplacona',
      idPlatnosci: transakcja.idPlatnosci!,
      kwotaGrosze: 13599,
      waluta: 'PLN',
    })
    const pierwszy = await obsluzWebhook(payload, 'testowy', cialo, naglowki(naglowek))
    expect(pierwszy).toEqual({ status: 200, tresc: { przyjeto: true, przejscie: 'przeszlo' } })

    const po = await payload.findByID({ collection: 'orders', id: zamowienie.id, depth: 0 })
    expect(po.status).toBe('oplacone')
    expect(po.platnosc).toMatchObject({
      dostawca: 'testowy',
      idPlatnosci: transakcja.idPlatnosci,
      sposobPotwierdzenia: 'webhook',
    })
    expect(po.platnosc?.potwierdzonoO).toBeTruthy()
    const t = await payload.findByID({ collection: 'transactions', id: transakcja.id, depth: 0 })
    expect(t.status).toBe('succeeded')

    const drugi = await obsluzWebhook(payload, 'testowy', cialo, naglowki(naglowek))
    expect(drugi).toEqual({ status: 200, tresc: { przyjeto: true, przejscie: 'juz-oplacone' } })
    const poDrugim = await payload.findByID({ collection: 'orders', id: zamowienie.id, depth: 0 })
    expect(poDrugim.platnosc?.potwierdzonoO).toBe(po.platnosc?.potwierdzonoO)
  })

  it('równoległe webhooki: dokładnie jedno przejście stanu', async () => {
    const { zamowienie, transakcja } = await zamowienieTestowe()
    const wysylka = vi.spyOn(payload, 'sendEmail')
    const zdarzenia = Array.from({ length: 8 }, () =>
      podpisaneZdarzenieTestowe({
        typ: 'platnosc.oplacona',
        idPlatnosci: transakcja.idPlatnosci!,
        kwotaGrosze: 13599,
        waluta: 'PLN',
      }),
    )
    const wyniki = await Promise.all(
      zdarzenia.map(({ cialo, naglowek }) =>
        obsluzWebhook(payload, 'testowy', cialo, naglowki(naglowek)),
      ),
    )
    const przejscia = wyniki.map((w) => w.tresc.przejscie)
    expect(wyniki.every((w) => w.status === 200)).toBe(true)
    expect(przejscia.filter((p) => p === 'przeszlo')).toHaveLength(1)
    expect(przejscia.filter((p) => p === 'juz-oplacone')).toHaveLength(7)
    expect(await status(zamowienie.id)).toBe('oplacone')
    const maileOplacenia = wysylka.mock.calls.filter(([w]) =>
      String(w.subject).includes(zamowienie.numer!),
    )
    expect(maileOplacenia).toHaveLength(1)
    wysylka.mockRestore()
  })

  it('webhook „nieudana”: transakcja nieudana, zamówienie anulowane, koszyk wolny do ponowienia', async () => {
    const { zamowienie, transakcja } = await zamowienieTestowe()
    const { cialo, naglowek } = podpisaneZdarzenieTestowe({
      typ: 'platnosc.nieudana',
      idPlatnosci: transakcja.idPlatnosci!,
      kwotaGrosze: 13599,
      waluta: 'PLN',
    })
    expect((await obsluzWebhook(payload, 'testowy', cialo, naglowki(naglowek))).status).toBe(200)
    expect(await status(zamowienie.id)).toBe('anulowane')
    const t = await payload.findByID({ collection: 'transactions', id: transakcja.id, depth: 0 })
    expect(t.status).toBe('failed')
    const koszyk = await payload.findByID({ collection: 'carts', id: idKoszyka(t.cart), depth: 0 })
    expect(koszyk.purchasedAt ?? null).toBeNull()

    // Spóźnione „opłacona” dla anulowanego zamówienia: zamówienie zostaje anulowane, ale wpłata
    // nie znika — transakcja „succeeded”, znacznik „wpłata do wyjaśnienia” i e-mail do sprzedawcy (A-06).
    // Adres sklepu spoza domen przykładowych: na adres z zasiewu (example.com) sklep nic nie wysyła.
    const SPRZEDAWCA = 'sprzedawca@pracownia-warstwa.pl'
    const poprzedni = await payload.findGlobal({ slug: 'ustawienia-sklepu', depth: 0 })
    await payload.updateGlobal({ slug: 'ustawienia-sklepu', data: { email: SPRZEDAWCA } })
    const wyslij = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    const pozne = podpisaneZdarzenieTestowe({
      typ: 'platnosc.oplacona',
      idPlatnosci: transakcja.idPlatnosci!,
      kwotaGrosze: 13599,
      waluta: 'PLN',
    })
    const odp = await obsluzWebhook(payload, 'testowy', pozne.cialo, naglowki(pozne.naglowek))
    expect(odp.status).toBe(200)
    expect(odp.tresc.przejscie).toBe('niedozwolone')
    expect(odp.tresc.wplataDoWyjasnienia).toBe(true)
    expect(await status(zamowienie.id)).toBe('anulowane')
    const poWplacie = await payload.findByID({
      collection: 'transactions',
      id: transakcja.id,
      depth: 0,
    })
    expect(poWplacie.status).toBe('succeeded')
    const zZnacznikiem = await payload.findByID({
      collection: 'orders',
      id: zamowienie.id,
      depth: 0,
    })
    expect(zZnacznikiem.wplataDoWyjasnienia?.kwotaGrosze).toBe(13599)
    expect(zZnacznikiem.wplataDoWyjasnienia?.idPlatnosci).toBe(transakcja.idPlatnosci)
    expect(zZnacznikiem.wplataDoWyjasnienia?.otrzymanoO).toBeTruthy()
    expect(wyslij).toHaveBeenCalledWith(expect.objectContaining({ to: SPRZEDAWCA }))

    // Powtórka tego samego webhooka nie zgłasza wpłaty drugi raz.
    wyslij.mockClear()
    const powtorka = await obsluzWebhook(payload, 'testowy', pozne.cialo, naglowki(pozne.naglowek))
    expect(powtorka.status).toBe(200)
    expect(powtorka.tresc.wplataDoWyjasnienia).toBe(false)
    expect(wyslij).not.toHaveBeenCalled()
    wyslij.mockRestore()
    await payload.updateGlobal({ slug: 'ustawienia-sklepu', data: { email: poprzedni.email } })
  })
})

describe('dostępność dostawców', () => {
  const zadanie = (url: string, cialo = '') =>
    ({
      payload,
      searchParams: new URL(url, 'http://localhost').searchParams,
      headers: new Headers(),
      text: async () => cialo,
    }) as unknown as PayloadRequest

  it('dostawca testowy jest niedostępny przy NODE_ENV=production (lista, webhook, bramka)', async () => {
    const { transakcja } = await zamowienieTestowe()
    vi.stubEnv('NODE_ENV', 'production')
    expect(znajdzDostawce('testowy')).toBeNull()
    expect(listaDostawcow().map((d) => d.id)).not.toContain('testowy')
    const { cialo, naglowek } = podpisaneZdarzenieTestowe({
      typ: 'platnosc.oplacona',
      idPlatnosci: transakcja.idPlatnosci!,
      kwotaGrosze: 13599,
      waluta: 'PLN',
    })
    expect((await obsluzWebhook(payload, 'testowy', cialo, naglowki(naglowek))).status).toBe(404)
    const bramka = await endpointBramkiTestowej.handler(
      zadanie(`/api/platnosci/testowy/bramka?platnosc=${transakcja.idPlatnosci}`),
    )
    expect(bramka.status).toBe(404)
    const zaplata = await endpointZaplatyTestowej.handler(
      zadanie('/api/platnosci/testowy/zaplac', `platnosc=${transakcja.idPlatnosci}&wynik=oplacona`),
    )
    expect(zaplata.status).toBe(404)
  })

  it('dostawca testowy jest niedostępny bez sekretu', () => {
    vi.stubEnv('PLATNOSCI_TESTOWE_SEKRET', '')
    expect(znajdzDostawce('testowy')).toBeNull()
  })

  it('poza produkcją z sekretem: przelew i testowy dostępne, szkielety P24/PayU nie', () => {
    const lista = listaDostawcow().map((d) => d.id)
    expect(lista).toContain('przelew')
    expect(lista).toContain('testowy')
    expect(lista).not.toContain('przelewy24')
    expect(lista).not.toContain('payu')
  })

  it('stripe jest niedostępny bez kompletu kluczy (lista i webhook 404)', async () => {
    for (const [klucz, sekret] of [
      ['', ''],
      ['sk_test_x', ''],
      ['', 'whsec_x'],
    ]) {
      vi.stubEnv('STRIPE_SECRET_KEY', klucz)
      vi.stubEnv('STRIPE_WEBHOOK_SECRET', sekret)
      expect(znajdzDostawce('stripe')).toBeNull()
      expect(listaDostawcow().map((d) => d.id)).not.toContain('stripe')
      expect((await obsluzWebhook(payload, 'stripe', '{}', new Headers())).status).toBe(404)
    }
  })
})

describe('webhook Stripe (podpis sprawdzany lokalnie, bez sieci)', () => {
  const SEKRET = 'whsec_test_lokalny_sekret_do_testow'

  async function zamowienieStripe(): Promise<{ zamowienie: Order; idSesji: string }> {
    const zamowienie = await zamowienieGoscia(payload)
    const idSesji = `cs_test_${zamowienie.id}_${Date.now()}`
    await payload.update({
      collection: 'transactions',
      where: { order: { equals: zamowienie.id } },
      data: { dostawca: 'stripe', idPlatnosci: idSesji },
      overrideAccess: true,
    })
    await payload.update({
      collection: 'orders',
      id: zamowienie.id,
      data: { platnosc: { dostawca: 'stripe', idPlatnosci: idSesji } },
      overrideAccess: true,
    })
    return { zamowienie, idSesji }
  }

  function zdarzenieStripe(
    typ: string,
    idSesji: string,
    kwota: number,
    waluta = 'pln',
    oplacona = true,
    idZamowienia: string | null = null,
  ) {
    const cialo = JSON.stringify({
      id: `evt_test_${Date.now()}`,
      object: 'event',
      type: typ,
      data: {
        object: {
          id: idSesji,
          object: 'checkout.session',
          amount_total: kwota,
          currency: waluta,
          payment_status: oplacona ? 'paid' : 'unpaid',
          // Jak sesja sklepu (`dostawcaStripe.rozpocznij`): id zamówienia w obu polach.
          client_reference_id: idZamowienia,
          metadata: idZamowienia ? { zamowienieId: idZamowienia } : {},
        },
      },
    })
    const podpis = new Stripe('sk_test_x').webhooks.generateTestHeaderString({
      payload: cialo,
      secret: SEKRET,
    })
    return { cialo, naglowki: new Headers({ 'stripe-signature': podpis }) }
  }

  it('zły podpis — 400; inna kwota — 409; poprawny — opłacone; niezapłacona sesja asynchroniczna — bez zmian', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_x')
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', SEKRET)
    const { zamowienie, idSesji } = await zamowienieStripe()

    const dobre = zdarzenieStripe('checkout.session.completed', idSesji, 13599)
    expect((await obsluzWebhook(payload, 'stripe', dobre.cialo, new Headers())).status).toBe(400)
    const obcy = new Headers({
      'stripe-signature': new Stripe('sk_test_x').webhooks.generateTestHeaderString({
        payload: dobre.cialo,
        secret: 'whsec_inny',
      }),
    })
    expect((await obsluzWebhook(payload, 'stripe', dobre.cialo, obcy)).status).toBe(400)

    const tania = zdarzenieStripe('checkout.session.completed', idSesji, 100)
    expect((await obsluzWebhook(payload, 'stripe', tania.cialo, tania.naglowki)).status).toBe(409)

    const nieoplacona = zdarzenieStripe('checkout.session.completed', idSesji, 13599, 'pln', false)
    expect(
      (await obsluzWebhook(payload, 'stripe', nieoplacona.cialo, nieoplacona.naglowki)).status,
    ).toBe(200)
    expect(await status(zamowienie.id)).toBe('oczekuje-na-platnosc')

    expect(
      (await obsluzWebhook(payload, 'stripe', dobre.cialo, dobre.naglowki)).tresc.przejscie,
    ).toBe('przeszlo')
    expect(await status(zamowienie.id)).toBe('oplacone')
  })

  it('transakcja bez zapisanego id płatności: webhook dopasowuje ją po metadata.zamowienieId', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_x')
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', SEKRET)
    const zamowienie = await zamowienieGoscia(payload)
    await payload.update({
      collection: 'transactions',
      where: { order: { equals: zamowienie.id } },
      data: { dostawca: 'stripe', idPlatnosci: null },
      overrideAccess: true,
    })
    const idSesji = `cs_test_sierota_${zamowienie.id}`
    const z = zdarzenieStripe(
      'checkout.session.completed',
      idSesji,
      13599,
      'pln',
      true,
      String(zamowienie.id),
    )
    expect((await obsluzWebhook(payload, 'stripe', z.cialo, z.naglowki)).tresc.przejscie).toBe(
      'przeszlo',
    )
    const t = await payload.find({
      collection: 'transactions',
      where: { order: { equals: zamowienie.id } },
      depth: 0,
    })
    expect(t.docs[0]?.idPlatnosci).toBe(idSesji)

    // Zamówienie, którego transakcja ma już id płatności, nie da się „przejąć” innym id — 404.
    const inne = await zamowienieStripe()
    const obce = zdarzenieStripe(
      'checkout.session.completed',
      'cs_test_obca',
      13599,
      'pln',
      true,
      String(inne.zamowienie.id),
    )
    expect((await obsluzWebhook(payload, 'stripe', obce.cialo, obce.naglowki)).status).toBe(404)
  })

  it('async_payment_succeeded opłaca zamówienie (np. Przelewy24)', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_x')
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', SEKRET)
    const { zamowienie, idSesji } = await zamowienieStripe()
    const z = zdarzenieStripe('checkout.session.async_payment_succeeded', idSesji, 13599)
    expect((await obsluzWebhook(payload, 'stripe', z.cialo, z.naglowki)).status).toBe(200)
    expect(await status(zamowienie.id)).toBe('oplacone')
  })
})
