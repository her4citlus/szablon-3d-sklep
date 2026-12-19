// @vitest-environment node
/**
 * Ciche awarie w obsłudze płatności: każda ma zostawić ślad (log z przyczyną, znacznik, e-mail do
 * sprzedawcy) albo dać dostawcy kod 5xx, żeby ponowił. Nigdy nie opłaca zamówienia bez
 * zweryfikowanego potwierdzenia.
 */
import Stripe from 'stripe'
import type { SQLiteAdapter } from '@payloadcms/db-sqlite'
import type { Payload, SendEmailOptions } from 'payload'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { pobierzDanePulpitu, pobierzPlatnosciDoSprawdzenia } from '@/panel/pulpit/dane'
import { sprawyZamowienia } from '@/platnosci/doWyjasnienia'
import { warunkowaZmianaStatusu } from '@/platnosci/przejscieStanu'
import { OPCJE_KLIENTA_STRIPE } from '@/platnosci/stripe'
import { NAGLOWEK_PODPISU_TESTOWEGO, podpisaneZdarzenieTestowe } from '@/platnosci/testowy'
import { obsluzWebhook, wyzerujAlarmPodpisu } from '@/platnosci/webhook'
import type { Order, Transaction } from '@/payload-types'
import { payloadTestowy, zamowienieGoscia } from '../../helpers/zamowienia'

let payload: Payload
let poprzedniEmail: string | null | undefined
const SPRZEDAWCA = 'sprzedawca@pracownia-warstwa.pl'
const SEKRET_STRIPE = 'whsec_test_niezawodnosc_lokalny'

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

const naglowki = (podpis: string) => new Headers({ [NAGLOWEK_PODPISU_TESTOWEGO]: podpis })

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

const oplacona = (transakcja: Transaction, kwotaGrosze = 13599, waluta = 'PLN') =>
  podpisaneZdarzenieTestowe({
    typ: 'platnosc.oplacona',
    idPlatnosci: transakcja.idPlatnosci!,
    kwotaGrosze,
    waluta,
  })

const odczytaj = (id: Order['id']) =>
  payload.findByID({ collection: 'orders', id, depth: 0, overrideAccess: true })

const tematy = (spy: { mock: { calls: unknown[][] } }): string[] =>
  spy.mock.calls.map(([w]) => String((w as SendEmailOptions).subject))

function zdarzenieStripe(idSesji: string, sekret: string) {
  const cialo = JSON.stringify({
    id: `evt_test_${Date.now()}`,
    object: 'event',
    type: 'checkout.session.completed',
    data: {
      object: {
        id: idSesji,
        object: 'checkout.session',
        amount_total: 13599,
        currency: 'pln',
        payment_status: 'paid',
      },
    },
  })
  const podpis = new Stripe('sk_test_x').webhooks.generateTestHeaderString({
    payload: cialo,
    secret: sekret,
  })
  return { cialo, naglowki: new Headers({ 'stripe-signature': podpis }) }
}

describe('1. odrzucany podpis webhooka', () => {
  it('Stripe: log błędu z przyczyną (bez treści i sekretów) i jeden e-mail do sprzedawcy na godzinę', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_x')
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', SEKRET_STRIPE)
    const bledy = vi.spyOn(payload.logger, 'error')
    const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)

    const obcy = zdarzenieStripe('cs_test_obcy_sekret', 'whsec_zly_sekret_u_operatora')
    expect((await obsluzWebhook(payload, 'stripe', obcy.cialo, obcy.naglowki)).status).toBe(400)
    expect((await obsluzWebhook(payload, 'stripe', obcy.cialo, obcy.naglowki)).status).toBe(400)

    const wpis = bledy.mock.calls
      .map(([w]) => w as Record<string, unknown>)
      .find((w) => typeof w.przyczyna === 'string')
    expect(wpis).toBeDefined()
    const tekstLogu = JSON.stringify(wpis)
    expect(tekstLogu).not.toContain(SEKRET_STRIPE)
    expect(tekstLogu).not.toContain('cs_test_obcy_sekret')

    const alarmy = wysylka.mock.calls.filter(([w]) => w.to === SPRZEDAWCA)
    expect(alarmy).toHaveLength(1)
    expect(String(alarmy[0]![0].subject)).toMatch(/webhook płatności odrzucany/i)
    expect(String(alarmy[0]![0].text)).not.toContain(SEKRET_STRIPE)
  })

  it('żądanie bez nagłówka podpisu (szum z internetu) nie budzi sprzedawcy', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_x')
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', SEKRET_STRIPE)
    const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    expect((await obsluzWebhook(payload, 'stripe', '{}', new Headers())).status).toBe(400)
    expect(wysylka).not.toHaveBeenCalled()
  })

  it('pulpit ostrzega o zamówieniach online czekających na płatność ponad 25 h', async () => {
    await zamowienieTestowe()
    const teraz = await pobierzDanePulpitu(payload, new Date())
    expect(teraz.czekaOnlineZaDlugo).toBe(0)
    const pozniej = await pobierzDanePulpitu(payload, new Date(Date.now() + 26 * 3600 * 1000))
    expect(pozniej.czekaOnlineZaDlugo).toBeGreaterThanOrEqual(1)
  })
})

describe('2. niezgodna kwota lub waluta', () => {
  it('409, zamówienie nieopłacone, znacznik do wyjaśnienia i jeden e-mail do sprzedawcy', async () => {
    const { zamowienie, transakcja } = await zamowienieTestowe()
    const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    const zle = oplacona(transakcja, 100)
    expect(
      (await obsluzWebhook(payload, 'testowy', zle.cialo, naglowki(zle.naglowek))).status,
    ).toBe(409)
    // Powtórka tego samego zdarzenia nie wysyła drugiego e-maila.
    expect(
      (await obsluzWebhook(payload, 'testowy', zle.cialo, naglowki(zle.naglowek))).status,
    ).toBe(409)
    const po = await odczytaj(zamowienie.id)
    expect(po.status).toBe('oczekuje-na-platnosc')
    const sprawy = await sprawyZamowienia(payload, zamowienie.id)
    expect(sprawy).toHaveLength(1)
    expect(sprawy[0]).toMatchObject({
      powod: 'kwota-niezgodna',
      kwotaGrosze: 100,
      waluta: 'PLN',
      dostawca: 'testowy',
      idPlatnosci: transakcja.idPlatnosci,
    })
    expect(sprawy[0]?.zgloszonoO).toBeTruthy()
    const doSprzedawcy = wysylka.mock.calls.filter(([w]) => w.to === SPRZEDAWCA)
    expect(doSprzedawcy).toHaveLength(1)
    expect(String(doSprzedawcy[0]![0].subject)).toContain(po.numer!)

    // Pulpit pokazuje najwyżej kilka najstarszych pozycji, a baza testów jest wspólna dla plików:
    // licznik sprawdzamy na pulpicie, obecność zamówienia — na pełnej liście tego samego zapytania.
    const pulpit = await pobierzDanePulpitu(payload)
    expect(pulpit.platnosciDoSprawdzeniaLacznie).toBeGreaterThanOrEqual(
      pulpit.platnosciDoSprawdzenia.length,
    )
    expect(pulpit.platnosciDoSprawdzenia.length).toBeGreaterThan(0)
    const wszystkie = await pobierzPlatnosciDoSprawdzenia(payload, 1000)
    expect(wszystkie.lacznie).toBe(pulpit.platnosciDoSprawdzeniaLacznie)
    expect(wszystkie.lista.map((p) => p.id)).toContain(zamowienie.id)
  })
})

describe('3. skutki opłacenia dokańczane przy powtórce webhooka', () => {
  it('nieudany e-mail: 500 (dostawca ponowi), ślad w historii; powtórka wysyła e-mail raz i kończy', async () => {
    const { zamowienie, transakcja } = await zamowienieTestowe()
    let pierwszy = true
    const wysylka = vi.spyOn(payload, 'sendEmail').mockImplementation(async (w) => {
      if (String(w.subject).includes('przyjęta') && pierwszy) {
        pierwszy = false
        throw new Error('SMTP: przekroczony czas połączenia')
      }
      return undefined
    })
    const z = oplacona(transakcja)
    const odp = await obsluzWebhook(payload, 'testowy', z.cialo, naglowki(z.naglowek))
    expect(odp.status).toBe(500)
    const po = await odczytaj(zamowienie.id)
    expect(po.status).toBe('oplacone')
    expect(po.skutkiOplaceniaO ?? null).toBeNull()
    expect(po.historia?.some((w) => /nie wyszedł/.test(w.kto))).toBe(true)

    const drugi = await obsluzWebhook(payload, 'testowy', z.cialo, naglowki(z.naglowek))
    expect(drugi).toEqual({ status: 200, tresc: { przyjeto: true, przejscie: 'juz-oplacone' } })
    const trzeci = await obsluzWebhook(payload, 'testowy', z.cialo, naglowki(z.naglowek))
    expect(trzeci.status).toBe(200)

    const koncowe = await odczytaj(zamowienie.id)
    expect(koncowe.skutkiOplaceniaO).toBeTruthy()
    expect(koncowe.emailOplaceniaO).toBeTruthy()
    // Jedna próba nieudana + dokładnie jedna udana wysyłka.
    expect(tematy(wysylka).filter((t) => t.includes('przyjęta'))).toHaveLength(2)
  })

  it('proces padł po zmianie stanu: powtórka uzupełnia szczegóły, historię, transakcję i e-mail', async () => {
    const { zamowienie, transakcja } = await zamowienieTestowe()
    // Sam warunkowy UPDATE stanu, bez żadnych skutków — jak po awarii procesu w połowie.
    expect(
      await warunkowaZmianaStatusu(payload, zamowienie.id, 'oczekuje-na-platnosc', 'oplacone'),
    ).toBe(true)
    const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    const z = oplacona(transakcja)
    const odp = await obsluzWebhook(payload, 'testowy', z.cialo, naglowki(z.naglowek))
    expect(odp.status).toBe(200)
    const po = await odczytaj(zamowienie.id)
    expect(po.platnosc).toMatchObject({ sposobPotwierdzenia: 'webhook', dostawca: 'testowy' })
    expect(po.platnosc?.potwierdzonoO).toBeTruthy()
    expect(po.historia?.some((w) => w.na === 'oplacone' && w.zrodlo === 'dostawca')).toBe(true)
    expect(po.skutkiOplaceniaO).toBeTruthy()
    const t = await payload.findByID({ collection: 'transactions', id: transakcja.id, depth: 0 })
    expect(t.status).toBe('succeeded')
    expect(tematy(wysylka).filter((s) => s.includes('przyjęta'))).toHaveLength(1)
  })
})

describe('4. wpłata po anulowaniu', () => {
  it('nieudany zapis znacznika: 500 i transakcja nadal nierozliczona; powtórka odnotowuje wpłatę', async () => {
    const { zamowienie, transakcja } = await zamowienieTestowe()
    const nieudana = podpisaneZdarzenieTestowe({
      typ: 'platnosc.nieudana',
      idPlatnosci: transakcja.idPlatnosci!,
      kwotaGrosze: 13599,
      waluta: 'PLN',
    })
    await obsluzWebhook(payload, 'testowy', nieudana.cialo, naglowki(nieudana.naglowek))
    expect((await odczytaj(zamowienie.id)).status).toBe('anulowane')

    vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    const aktualizacja = payload.update.bind(payload)
    const awaria = vi.spyOn(payload, 'update').mockImplementation(((argumenty: {
      data?: Record<string, unknown>
    }) => {
      if (argumenty.data && 'wplataDoWyjasnienia' in argumenty.data) {
        return Promise.reject(new Error('baza zablokowana'))
      }
      return aktualizacja(argumenty as never)
    }) as never)
    const z = oplacona(transakcja)
    const odp = await obsluzWebhook(payload, 'testowy', z.cialo, naglowki(z.naglowek))
    expect(odp.status).toBe(500)
    const t = await payload.findByID({ collection: 'transactions', id: transakcja.id, depth: 0 })
    expect(t.status).not.toBe('succeeded')
    awaria.mockRestore()

    const powtorka = await obsluzWebhook(payload, 'testowy', z.cialo, naglowki(z.naglowek))
    expect(powtorka.status).toBe(200)
    expect(powtorka.tresc.wplataDoWyjasnienia).toBe(true)
    expect((await odczytaj(zamowienie.id)).wplataDoWyjasnienia?.otrzymanoO).toBeTruthy()
    const po = await payload.findByID({ collection: 'transactions', id: transakcja.id, depth: 0 })
    expect(po.status).toBe('succeeded')
  })
})

describe('8. płatność nieudana', () => {
  it('anulowanie po „nieudanej” wysyła klientowi e-mail', async () => {
    const { zamowienie, transakcja } = await zamowienieTestowe()
    const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    const z = podpisaneZdarzenieTestowe({
      typ: 'platnosc.nieudana',
      idPlatnosci: transakcja.idPlatnosci!,
      kwotaGrosze: 13599,
      waluta: 'PLN',
    })
    expect((await obsluzWebhook(payload, 'testowy', z.cialo, naglowki(z.naglowek))).status).toBe(
      200,
    )
    const doKlienta = wysylka.mock.calls.filter(
      ([w]) => w.to === zamowienie.customerEmail && String(w.subject).includes('anulowane'),
    )
    expect(doKlienta).toHaveLength(1)
    // Powtórka nie wysyła drugi raz.
    await obsluzWebhook(payload, 'testowy', z.cialo, naglowki(z.naglowek))
    expect(tematy(wysylka).filter((t) => t.includes('anulowane'))).toHaveLength(1)
  })
})

describe('11. klient Stripe i wyścig przy przejściu stanu', () => {
  it('klient Stripe ma limit czasu i ponowienia', () => {
    expect(OPCJE_KLIENTA_STRIPE.timeout).toBe(20_000)
    expect(OPCJE_KLIENTA_STRIPE.maxNetworkRetries).toBe(2)
  })

  it('UPDATE nie trafił, a zamówienie nadal czeka na płatność: 500, żeby dostawca ponowił', async () => {
    const { zamowienie, transakcja } = await zamowienieTestowe()
    const adapter = payload.db as unknown as SQLiteAdapter
    const pusty = { set: () => ({ where: () => ({ returning: async () => [] }) }) }
    const oryginal = adapter.drizzle.update.bind(adapter.drizzle)
    let pierwszy = true
    vi.spyOn(adapter.drizzle, 'update').mockImplementation(((tabela: unknown) => {
      if (tabela === adapter.tables.orders && pierwszy) {
        pierwszy = false
        return pusty
      }
      return oryginal(tabela as never)
    }) as never)
    const z = oplacona(transakcja)
    const odp = await obsluzWebhook(payload, 'testowy', z.cialo, naglowki(z.naglowek))
    expect(odp.status).toBe(500)
    expect((await odczytaj(zamowienie.id)).status).toBe('oczekuje-na-platnosc')
  })
})
