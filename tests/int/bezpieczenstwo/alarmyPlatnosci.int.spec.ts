// @vitest-environment node
/**
 * Przegląd bezpieczeństwa: e-mail do sprzedawcy o sprawie płatności nie ginie,
 * gdy odczyt potrzebny do e-maila rzuci (znacznik zapisuje się dopiero po odczycie, więc ponowienie
 * przez dostawcę wysyła e-mail dokładnie raz), a zły podpis i zły format webhooka mają osobne okna
 * ostrzeżeń (zmyślone żądanie z nagłówkiem podpisu nie tłumi ostrzeżenia o formacie „Thin”).
 */
import Stripe from 'stripe'
import type { Payload, SendEmailOptions } from 'payload'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { odnotujSprawePoPlatnosci } from '@/platnosci/sprawyPoPlatnosci'
import { sprawyZamowienia } from '@/platnosci/doWyjasnienia'
import { warunkowaZmianaStatusu } from '@/platnosci/przejscieStanu'
import {
  NAGLOWEK_PODPISU_TESTOWEGO,
  dostawcaTestowy,
  podpisaneZdarzenieTestowe,
} from '@/platnosci/testowy'
import { obsluzWebhook, wyzerujAlarmPodpisu } from '@/platnosci/webhook'
import type { Order, Transaction } from '@/payload-types'
import { payloadTestowy, zamowienieGoscia } from '../../helpers/zamowienia'

let payload: Payload
let poprzedniEmail: string | null | undefined
const SPRZEDAWCA = 'sprzedawca-alarmy@pracownia-warstwa.pl'
const SEKRET_STRIPE = 'whsec_test_alarmy_lokalny'

beforeAll(async () => {
  payload = await payloadTestowy()
  poprzedniEmail = (await payload.findGlobal({ slug: 'ustawienia-sklepu', depth: 0 })).email
  // Adres spoza domen przykładowych — na adres z zasiewu (example.com) sklep nic nie wysyła.
  await payload.updateGlobal({ slug: 'ustawienia-sklepu', data: { email: SPRZEDAWCA } })
})

afterAll(async () => {
  await payload.updateGlobal({ slug: 'ustawienia-sklepu', data: { email: poprzedniEmail } })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  wyzerujAlarmPodpisu()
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

const odczytaj = (id: Order['id']) =>
  payload.findByID({ collection: 'orders', id, depth: 0, overrideAccess: true })

/** Najnowsza sprawa „płatność do sprawdzenia” zamówienia (kolekcja `sprawy-platnosci`). */
const ostatniaSprawa = async (id: Order['id']) => (await sprawyZamowienia(payload, id)).at(-1)
const doSprzedawcy = (spy: { mock: { calls: unknown[][] } }): SendEmailOptions[] =>
  spy.mock.calls.map(([w]) => w as SendEmailOptions).filter((w) => w.to === SPRZEDAWCA)

/** Pierwszy odczyt numeru zamówienia (`select: { numer }`) rzuca — jak chwilowo zajęta baza. */
function awariaOdczytuNumeru(): void {
  const odczyt = payload.findByID.bind(payload)
  let pierwszy = true
  vi.spyOn(payload, 'findByID').mockImplementation(((argumenty: {
    collection: string
    select?: Record<string, unknown>
  }) => {
    if (pierwszy && argumenty.collection === 'orders' && argumenty.select?.numer) {
      pierwszy = false
      return Promise.reject(new Error('baza zablokowana'))
    }
    return odczyt(argumenty as never)
  }) as never)
}

describe('e-mail o sprawie płatności po błędzie odczytu', () => {
  it('zwrot: błąd odczytu numeru — bez znacznika; ponowienie wysyła e-mail dokładnie raz', async () => {
    const { zamowienie, transakcja } = await zamowienieTestowe()
    await warunkowaZmianaStatusu(payload, zamowienie.id, 'oczekuje-na-platnosc', 'oplacone')
    const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    awariaOdczytuNumeru()
    const sprawa = {
      rodzaj: 'do-wyjasnienia' as const,
      powod: 'zwrot' as const,
      idZdarzenia: 'evt_zwrot_alarm',
      idPlatnosci: transakcja.idPlatnosci!,
      kwotaGrosze: 13599,
      waluta: 'PLN',
      szczegoly: ['Zwrot testowy.'],
    }

    // Wyjątek → webhook odpowie 500 i dostawca ponowi.
    await expect(odnotujSprawePoPlatnosci(payload, dostawcaTestowy, sprawa)).rejects.toThrow(
      'baza zablokowana',
    )
    expect(await sprawyZamowienia(payload, zamowienie.id)).toHaveLength(0)
    expect(doSprzedawcy(wysylka)).toHaveLength(0)

    expect(await odnotujSprawePoPlatnosci(payload, dostawcaTestowy, sprawa)).toBe('odnotowano')
    expect(await odnotujSprawePoPlatnosci(payload, dostawcaTestowy, sprawa)).toBe('powtorka')
    const po = await odczytaj(zamowienie.id)
    expect((await ostatniaSprawa(zamowienie.id))?.powod).toBe('zwrot')
    expect(await sprawyZamowienia(payload, zamowienie.id)).toHaveLength(1)
    const maile = doSprzedawcy(wysylka)
    expect(maile).toHaveLength(1)
    expect(String(maile[0]!.subject)).toContain(po.numer!)
  })

  it('niezgodna kwota: błąd odczytu numeru — bez znacznika; ponowienie wysyła e-mail dokładnie raz', async () => {
    const { zamowienie, transakcja } = await zamowienieTestowe()
    const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    awariaOdczytuNumeru()
    const zle = podpisaneZdarzenieTestowe({
      typ: 'platnosc.oplacona',
      idPlatnosci: transakcja.idPlatnosci!,
      kwotaGrosze: 100,
      waluta: 'PLN',
    })
    const naglowki = new Headers({ [NAGLOWEK_PODPISU_TESTOWEGO]: zle.naglowek })

    expect((await obsluzWebhook(payload, 'testowy', zle.cialo, naglowki)).status).toBe(409)
    expect(await sprawyZamowienia(payload, zamowienie.id)).toHaveLength(0)
    expect(doSprzedawcy(wysylka)).toHaveLength(0)

    expect((await obsluzWebhook(payload, 'testowy', zle.cialo, naglowki)).status).toBe(409)
    expect((await obsluzWebhook(payload, 'testowy', zle.cialo, naglowki)).status).toBe(409)
    const po = await odczytaj(zamowienie.id)
    expect(po.status).toBe('oczekuje-na-platnosc')
    expect((await ostatniaSprawa(zamowienie.id))?.powod).toBe('kwota-niezgodna')
    expect(await sprawyZamowienia(payload, zamowienie.id)).toHaveLength(1)
    const maile = doSprzedawcy(wysylka)
    expect(maile).toHaveLength(1)
    expect(String(maile[0]!.subject)).toContain(po.numer!)
  })
})

describe('osobne okna ostrzeżeń: podpis i format', () => {
  function podpisane(cialo: string, sekret: string): Headers {
    const podpis = new Stripe('sk_test_x').webhooks.generateTestHeaderString({
      payload: cialo,
      secret: sekret,
    })
    return new Headers({ 'stripe-signature': podpis })
  }

  it('zmyślone żądanie ze złym podpisem nie tłumi ostrzeżenia o formacie „Thin” (i odwrotnie)', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_x')
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', SEKRET_STRIPE)
    const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)

    const zmyslone = JSON.stringify({ id: 'evt_zmyslone', object: 'event', type: 'x' })
    const zlyPodpis = podpisane(zmyslone, 'whsec_ktos_inny')
    expect((await obsluzWebhook(payload, 'stripe', zmyslone, zlyPodpis)).status).toBe(400)

    const thin = JSON.stringify({
      id: 'evt_thin_alarm',
      object: 'v2.core.event',
      type: 'v1.checkout.session.completed',
      related_object: { id: 'cs_test_thin_alarm', type: 'checkout.session' },
    })
    const odp = await obsluzWebhook(payload, 'stripe', thin, podpisane(thin, SEKRET_STRIPE))
    expect(odp.status).toBe(400)
    expect(odp.tresc.blad).toBe('Nieobsługiwany format.')
    // Kolejne złe podpisy i złe formaty w tej samej godzinie — bez dalszych e-maili.
    await obsluzWebhook(payload, 'stripe', zmyslone, zlyPodpis)
    await obsluzWebhook(payload, 'stripe', thin, podpisane(thin, SEKRET_STRIPE))

    const tematy = doSprzedawcy(wysylka).map((w) => String(w.subject))
    expect(tematy).toHaveLength(2)
    expect(tematy.filter((t) => /odrzucany/i.test(t))).toHaveLength(1)
    expect(tematy.filter((t) => /złym formacie/i.test(t))).toHaveLength(1)
  })
})
