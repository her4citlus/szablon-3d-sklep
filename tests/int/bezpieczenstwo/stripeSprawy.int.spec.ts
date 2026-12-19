// @vitest-environment node
/**
 * Stripe a dokumentacja: jawna wersja API, klucz idempotencji odporny na
 * wyczyszczenie bazy, wygaszanie otwartej sesji przy anulowaniu i ręcznym opłaceniu, zwroty i spory
 * jako „płatność do sprawdzenia” (bez zmiany stanu), druga wpłata po ręcznym opłaceniu, zdarzenia
 * w formacie „Thin” i płatności spoza sklepu. Bez sieci: podpis liczony lokalnie, API Stripe
 * zastąpione atrapami na kliencie z `klientStripe()`.
 */
import Stripe from 'stripe'
import type { Payload } from 'payload'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { KONTEKST_ZMIANA_SYSTEMOWA } from '@/collections/Zamowienia/historia'
import { poOplaceniu } from '@/lib/zamowienie/poOplaceniu'
import { pobierzPlatnosciDoSprawdzenia } from '@/panel/pulpit/dane'
import { skutkiZmianyStanu } from '@/lib/zamowienie/poZmianieStanu'
import { sprawyZamowienia } from '@/platnosci/doWyjasnienia'
import { warunkowaZmianaStatusu } from '@/platnosci/przejscieStanu'
import {
  OPCJE_KLIENTA_STRIPE,
  dostawcaStripe,
  kluczIdempotencjiStripe,
  klientStripe,
} from '@/platnosci/stripe'
import { obsluzWebhook, wyzerujAlarmPodpisu } from '@/platnosci/webhook'
import type { Order } from '@/payload-types'
import { payloadTestowy, zamowienieGoscia } from '../../helpers/zamowienia'

const SEKRET = 'whsec_test_sprawy_stripe'
const KWOTA = 13599
let payload: Payload

beforeAll(async () => {
  payload = await payloadTestowy()
})

beforeEach(() => {
  vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_sprawy')
  vi.stubEnv('STRIPE_WEBHOOK_SECRET', SEKRET)
  wyzerujAlarmPodpisu()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

function podpisane(zdarzenie: Record<string, unknown>) {
  const cialo = JSON.stringify({ object: 'event', id: `evt_${Math.random()}`, ...zdarzenie })
  const podpis = new Stripe('sk_test_x').webhooks.generateTestHeaderString({
    payload: cialo,
    secret: SEKRET,
  })
  return { cialo, naglowki: new Headers({ 'stripe-signature': podpis }) }
}

const wyslij = (zdarzenie: Record<string, unknown>) => {
  const { cialo, naglowki } = podpisane(zdarzenie)
  return obsluzWebhook(payload, 'stripe', cialo, naglowki)
}

async function zamowienieStripe(): Promise<{ zamowienie: Order; idSesji: string }> {
  const zamowienie = await zamowienieGoscia(payload)
  const idSesji = `cs_test_sprawy_${zamowienie.id}_${Date.now()}`
  await payload.update({
    collection: 'transactions',
    where: { order: { equals: zamowienie.id } },
    data: { dostawca: 'stripe', idPlatnosci: idSesji, status: 'pending' },
    overrideAccess: true,
  })
  await payload.update({
    collection: 'orders',
    id: zamowienie.id,
    data: { platnosc: { dostawca: 'stripe', idPlatnosci: idSesji } },
    overrideAccess: true,
    context: { [KONTEKST_ZMIANA_SYSTEMOWA]: true },
  })
  return { zamowienie, idSesji }
}

const zamowienie = (id: Order['id']) =>
  payload.findByID({ collection: 'orders', id, depth: 0, overrideAccess: true })

/** Najnowsza sprawa „płatność do sprawdzenia” zamówienia (kolekcja `sprawy-platnosci`). */
const ostatniaSprawa = async (id: Order['id']) => (await sprawyZamowienia(payload, id)).at(-1)

/** Atrapa wyszukiwania sesji po payment_intent. */
function sesjaDlaPlatnosci(
  idSesji: string | null,
  sesja: { client_reference_id?: string | null; metadata?: Record<string, string> } = {},
) {
  return vi.spyOn(klientStripe().checkout.sessions, 'list').mockResolvedValue({
    object: 'list',
    data: idSesji
      ? [
          {
            id: idSesji,
            client_reference_id: sesja.client_reference_id ?? null,
            metadata: sesja.metadata ?? {},
          },
        ]
      : [],
    has_more: false,
    url: '/v1/checkout/sessions',
  } as never)
}

describe('klient Stripe', () => {
  it('ma jawną wersję API równą wersji wbudowanej w SDK', () => {
    expect(OPCJE_KLIENTA_STRIPE.apiVersion).toBe('2025-08-27.basil')
    expect(OPCJE_KLIENTA_STRIPE.apiVersion).toBe(Stripe.API_VERSION)
  })

  it('klucz idempotencji sesji zawiera klucz próby zamówienia', async () => {
    expect(kluczIdempotencjiStripe(7, 'abc')).toBe('zamowienie-7-abc')
    expect(kluczIdempotencjiStripe(7, null)).toBe('zamowienie-7')
    const utworz = vi
      .spyOn(klientStripe().checkout.sessions, 'create')
      .mockResolvedValue({ id: 'cs_test_nowa', url: 'https://checkout.stripe.com/x' } as never)
    await dostawcaStripe.rozpocznij(
      {
        id: 41,
        numer: 'T/41',
        kwotaGrosze: 1000,
        waluta: 'PLN',
        email: 'klient@test.local',
        pozycje: [{ nazwa: 'Brelok', ilosc: 1, cenaJednostkowaGrosze: 1000 }],
        dostawa: { nazwa: 'Odbiór', cenaGrosze: 0 },
        adresPowrotu: 'http://localhost/z',
        adresAnulowania: 'http://localhost/z?anulowano=1',
        adresSklepu: 'http://localhost',
        kluczIdempotencji: 'proba-123',
      },
      { payload },
    )
    // `create` ma przeciążenia, więc typ wywołania nie zna drugiego argumentu (opcji żądania).
    expect((utworz.mock.calls[0] as unknown[] | undefined)?.[1]).toEqual({
      idempotencyKey: 'zamowienie-41-proba-123', // gitleaks:allow (klucz idempotencji, nie sekret)
    })
  })
})

describe('wygaszanie otwartej sesji', () => {
  it('anulowanie zamówienia wygasza sesję Checkout', async () => {
    const { zamowienie: z, idSesji } = await zamowienieStripe()
    const wygas = vi
      .spyOn(klientStripe().checkout.sessions, 'expire')
      .mockResolvedValue({ id: idSesji, status: 'expired' } as never)
    expect(await warunkowaZmianaStatusu(payload, z.id, 'oczekuje-na-platnosc', 'anulowane')).toBe(
      true,
    )
    await skutkiZmianyStanu(payload, await zamowienie(z.id), 'oczekuje-na-platnosc', 'anulowane')
    expect(wygas).toHaveBeenCalledTimes(1)
    expect(wygas.mock.calls[0]?.[0]).toBe(idSesji)
    const t = await payload.find({
      collection: 'transactions',
      where: { order: { equals: z.id } },
      depth: 0,
    })
    expect(t.docs[0]?.status).toBe('cancelled')
  })

  it('sesja już zamknięta albo błąd API nie blokuje anulowania', async () => {
    const { zamowienie: z } = await zamowienieStripe()
    vi.spyOn(klientStripe().checkout.sessions, 'expire').mockRejectedValue(
      new Stripe.errors.StripeInvalidRequestError({
        message: 'Session is not open',
        type: 'invalid_request_error',
      }),
    )
    const odczyt = vi
      .spyOn(klientStripe().checkout.sessions, 'retrieve')
      .mockResolvedValue({ status: 'complete' } as never)
    expect(await dostawcaStripe.zamknijPlatnosc?.('cs_test_x')).toBe('nie-otwarta')
    expect(odczyt).toHaveBeenCalled()

    vi.spyOn(klientStripe().checkout.sessions, 'expire').mockRejectedValue(new Error('sieć'))
    await warunkowaZmianaStatusu(payload, z.id, 'oczekuje-na-platnosc', 'anulowane')
    await expect(
      skutkiZmianyStanu(payload, await zamowienie(z.id), 'oczekuje-na-platnosc', 'anulowane'),
    ).resolves.toBeUndefined()
    const t = await payload.find({
      collection: 'transactions',
      where: { order: { equals: z.id } },
      depth: 0,
    })
    expect(t.docs[0]?.status).toBe('cancelled')
  })

  it('ręczne opłacenie wygasza sesję; opłacenie przez webhook — nie', async () => {
    const { zamowienie: z, idSesji } = await zamowienieStripe()
    const wygas = vi
      .spyOn(klientStripe().checkout.sessions, 'expire')
      .mockResolvedValue({ id: idSesji, status: 'expired' } as never)
    await poOplaceniu(payload, z.id, { idPlatnosci: idSesji })
    expect(wygas).not.toHaveBeenCalled()

    const drugie = await zamowienieStripe()
    await poOplaceniu(payload, drugie.zamowienie.id, {})
    expect(wygas).toHaveBeenCalledWith(drugie.idSesji, {}, expect.any(Object))
  })
})

describe('zwroty i spory', () => {
  it('charge.refunded: stan bez zmian, znacznik „zwrot”, powtórka bez drugiego zgłoszenia', async () => {
    const { zamowienie: z, idSesji } = await zamowienieStripe()
    await warunkowaZmianaStatusu(payload, z.id, 'oczekuje-na-platnosc', 'oplacone')
    const lista = sesjaDlaPlatnosci(idSesji)
    const zdarzenie = {
      type: 'charge.refunded',
      data: {
        object: {
          object: 'charge',
          id: 'ch_1',
          payment_intent: 'pi_1',
          amount: KWOTA,
          amount_refunded: 5000,
          refunded: false,
          currency: 'pln',
        },
      },
    }
    const odp = await wyslij(zdarzenie)
    expect(odp.status).toBe(200)
    expect(odp.tresc.sprawa).toBe('odnotowano')
    expect(lista.mock.calls[0]?.[0]).toEqual({ payment_intent: 'pi_1', limit: 1 })
    const po = await zamowienie(z.id)
    expect(po.status).toBe('oplacone')
    const sprawa = await ostatniaSprawa(z.id)
    expect(sprawa?.powod).toBe('zwrot')
    expect(sprawa?.kwotaGrosze).toBe(5000)
    expect(sprawa?.idPlatnosci).toBe(idSesji)

    expect((await wyslij(zdarzenie)).tresc.sprawa).toBe('powtorka')
    expect(await sprawyZamowienia(payload, z.id)).toHaveLength(1)
  })

  it('charge.dispute.created i refund.failed: znacznik „spor” / „zwrot-nieudany”, stan bez zmian', async () => {
    const { zamowienie: z, idSesji } = await zamowienieStripe()
    await warunkowaZmianaStatusu(payload, z.id, 'oczekuje-na-platnosc', 'oplacone')
    sesjaDlaPlatnosci(idSesji)
    const spor = await wyslij({
      type: 'charge.dispute.created',
      data: {
        object: {
          object: 'dispute',
          id: 'du_1',
          payment_intent: 'pi_2',
          charge: 'ch_2',
          amount: KWOTA,
          currency: 'pln',
          reason: 'product_not_received',
          evidence_details: { due_by: 1_800_000_000 },
        },
      },
    })
    expect(spor.status).toBe(200)
    let po = await zamowienie(z.id)
    expect(po.status).toBe('oplacone')
    expect((await ostatniaSprawa(z.id))?.powod).toBe('spor')

    const nieudany = await wyslij({
      type: 'refund.failed',
      data: {
        object: {
          object: 'refund',
          id: 're_1',
          payment_intent: 'pi_2',
          amount: KWOTA,
          currency: 'pln',
          failure_reason: 'expired_or_canceled_card',
        },
      },
    })
    expect(nieudany.status).toBe(200)
    po = await zamowienie(z.id)
    expect(po.status).toBe('oplacone')
    // Spór zostaje obok nieudanego zwrotu — nowa sprawa nie nadpisuje starszej.
    expect((await sprawyZamowienia(payload, z.id)).map((s) => s.powod)).toEqual([
      'spor',
      'zwrot-nieudany',
    ])
  })

  it('zwrot płatności spoza sklepu: 200, nic nie oznacza', async () => {
    sesjaDlaPlatnosci(null)
    const odp = await wyslij({
      type: 'charge.refunded',
      data: {
        object: {
          object: 'charge',
          id: 'ch_obcy',
          payment_intent: 'pi_obcy',
          amount: 100,
          amount_refunded: 100,
          refunded: true,
          currency: 'pln',
        },
      },
    })
    expect(odp.status).toBe(200)
    expect(odp.tresc.sprawa).toBe('nieznana-platnosc')
  })

  it('błąd API przy szukaniu sesji — wyjątek (endpoint odpowie 500, Stripe ponowi)', async () => {
    vi.spyOn(klientStripe().checkout.sessions, 'list').mockRejectedValue(new Error('sieć'))
    await expect(
      wyslij({
        type: 'charge.refunded',
        data: {
          object: {
            object: 'charge',
            id: 'ch_x',
            payment_intent: 'pi_x',
            amount: 1,
            amount_refunded: 1,
            refunded: true,
            currency: 'pln',
          },
        },
      }),
    ).rejects.toThrow('sieć')
  })
})

describe('druga wpłata, format „Thin”, płatność spoza sklepu', () => {
  it('webhook „opłacona” po ręcznym opłaceniu: znacznik „druga-wplata” raz', async () => {
    const { zamowienie: z, idSesji } = await zamowienieStripe()
    await warunkowaZmianaStatusu(payload, z.id, 'oczekuje-na-platnosc', 'oplacone')
    await payload.update({
      collection: 'orders',
      id: z.id,
      // Jak „Oznacz jako opłacone” w panelu (`hooki.ts`): data potwierdzenia i sposób „ręcznie”.
      data: {
        platnosc: {
          dostawca: 'stripe',
          idPlatnosci: idSesji,
          potwierdzonoO: new Date().toISOString(),
          sposobPotwierdzenia: 'recznie',
        },
      },
      overrideAccess: true,
      context: { [KONTEKST_ZMIANA_SYSTEMOWA]: true },
    })
    const zdarzenie = {
      type: 'checkout.session.completed',
      data: {
        object: {
          object: 'checkout.session',
          id: idSesji,
          amount_total: KWOTA,
          currency: 'pln',
          payment_status: 'paid',
          client_reference_id: String(z.id),
        },
      },
    }
    const odp = await wyslij(zdarzenie)
    expect(odp.status).toBe(200)
    expect(odp.tresc.przejscie).toBe('juz-oplacone')
    expect(odp.tresc.drugaWplata).toBe(true)
    expect((await ostatniaSprawa(z.id))?.powod).toBe('druga-wplata')
    expect((await wyslij(zdarzenie)).tresc.drugaWplata).toBeUndefined()
  })

  it('powtórka webhooka po opłaceniu przez webhook nie jest drugą wpłatą', async () => {
    const { zamowienie: z, idSesji } = await zamowienieStripe()
    const zdarzenie = {
      type: 'checkout.session.completed',
      data: {
        object: {
          object: 'checkout.session',
          id: idSesji,
          amount_total: KWOTA,
          currency: 'pln',
          payment_status: 'paid',
          client_reference_id: String(z.id),
        },
      },
    }
    expect((await wyslij(zdarzenie)).tresc.przejscie).toBe('przeszlo')
    const powtorka = await wyslij(zdarzenie)
    expect(powtorka.tresc.przejscie).toBe('juz-oplacone')
    expect(powtorka.tresc.drugaWplata).toBeUndefined()
    expect(await sprawyZamowienia(payload, z.id)).toHaveLength(0)
  })

  it('zdarzenie bez data.object (format „Thin”) — 400 z opisem, zamówienie bez zmian', async () => {
    const odp = await wyslij({
      object: 'v2.core.event',
      type: 'v1.checkout.session.completed',
      related_object: { id: 'cs_test_thin', type: 'checkout.session' },
    })
    expect(odp.status).toBe(400)
    expect(odp.tresc.blad).toBe('Nieobsługiwany format.')
  })

  it('opłacona sesja bez id zamówienia sklepu (np. Payment Link) — 200, z id zamówienia — 404', async () => {
    const obca = await wyslij({
      type: 'checkout.session.completed',
      data: {
        object: {
          object: 'checkout.session',
          id: 'cs_test_payment_link',
          amount_total: 500,
          currency: 'pln',
          payment_status: 'paid',
          client_reference_id: null,
          metadata: {},
        },
      },
    })
    expect(obca.status).toBe(200)
    expect(obca.tresc.zignorowano).toBe('platnosc-spoza-sklepu')

    const nieznana = await wyslij({
      type: 'checkout.session.completed',
      data: {
        object: {
          object: 'checkout.session',
          id: 'cs_test_nieznana',
          amount_total: 500,
          currency: 'pln',
          payment_status: 'paid',
          // Sesja sklepu: id zamówienia w metadanych (i w client_reference_id).
          client_reference_id: '999999',
          metadata: { zamowienieId: '999999' },
        },
      },
    })
    expect(nieznana.status).toBe(404)
  })
})

/**
 * W Payment Linku kupujący sam ustawia `client_reference_id` parametrem adresu. Id zamówienia sklep
 * bierze więc tylko z `metadata.zamowienieId` (ustawia je sam przy tworzeniu sesji); sesja
 * z `client_reference_id`, ale bez tych metadanych albo z innymi — płatność spoza sklepu.
 */
describe('id zamówienia tylko z metadanych sklepu', () => {
  /** Zamówienie Stripe, którego transakcja nie ma zapisanego id sesji (zapis po starcie się nie udał). */
  async function zamowienieSierota(): Promise<Order> {
    const z = await zamowienieGoscia(payload)
    await payload.update({
      collection: 'transactions',
      where: { order: { equals: z.id } },
      data: { dostawca: 'stripe', idPlatnosci: null, status: 'pending' },
      overrideAccess: true,
    })
    await payload.update({
      collection: 'orders',
      id: z.id,
      data: { platnosc: { dostawca: 'stripe' } },
      overrideAccess: true,
      context: { [KONTEKST_ZMIANA_SYSTEMOWA]: true },
    })
    return z
  }

  const oplaconaSesja = (id: string, pola: Record<string, unknown>) => ({
    type: 'checkout.session.completed',
    data: {
      object: {
        object: 'checkout.session',
        id,
        amount_total: KWOTA,
        currency: 'pln',
        payment_status: 'paid',
        ...pola,
      },
    },
  })

  const idTransakcji = async (id: Order['id']) =>
    (
      await payload.find({
        collection: 'transactions',
        where: { order: { equals: id } },
        depth: 0,
        overrideAccess: true,
      })
    ).docs[0]?.idPlatnosci ?? null

  it('Payment Link z client_reference_id cudzego zamówienia, bez metadanych — 200, zamówienie bez zmian', async () => {
    const z = await zamowienieSierota()
    const odp = await wyslij(
      oplaconaSesja('cs_test_link_bez_meta', { client_reference_id: String(z.id), metadata: {} }),
    )
    expect(odp.status).toBe(200)
    expect(odp.tresc.zignorowano).toBe('platnosc-spoza-sklepu')
    expect((await zamowienie(z.id)).status).toBe('oczekuje-na-platnosc')
    expect(await idTransakcji(z.id)).toBeNull()
  })

  it('client_reference_id różny od metadata.zamowienieId — płatność obca, 200 bez działania', async () => {
    const z = await zamowienieSierota()
    const odp = await wyslij(
      oplaconaSesja('cs_test_link_rozne', {
        client_reference_id: String(z.id),
        metadata: { zamowienieId: '999999' },
      }),
    )
    expect(odp.status).toBe(200)
    expect(odp.tresc.zignorowano).toBe('platnosc-spoza-sklepu')
    expect((await zamowienie(z.id)).status).toBe('oczekuje-na-platnosc')
  })

  it('sesja sklepu (metadata.zamowienieId) dopasowuje transakcję bez zapisanego id płatności', async () => {
    const z = await zamowienieSierota()
    const odp = await wyslij(
      oplaconaSesja('cs_test_sklep_sierota', {
        client_reference_id: String(z.id),
        metadata: { zamowienieId: String(z.id) },
      }),
    )
    expect(odp.tresc.przejscie).toBe('przeszlo')
    expect(await idTransakcji(z.id)).toBe('cs_test_sklep_sierota')
  })

  const zwrotPlatnosci = (pi: string) => ({
    type: 'charge.refunded',
    data: {
      object: {
        object: 'charge',
        id: `ch_${pi}`,
        payment_intent: pi,
        amount: KWOTA,
        amount_refunded: KWOTA,
        refunded: true,
        currency: 'pln',
      },
    },
  })

  it('zwrot płatności z Payment Linku z client_reference_id cudzego zamówienia — nic nie oznacza', async () => {
    const { zamowienie: z } = await zamowienieStripe()
    await warunkowaZmianaStatusu(payload, z.id, 'oczekuje-na-platnosc', 'oplacone')
    sesjaDlaPlatnosci('cs_test_link_zwrot', { client_reference_id: String(z.id) })
    const odp = await wyslij(zwrotPlatnosci('pi_link'))
    expect(odp.status).toBe(200)
    expect(odp.tresc.sprawa).toBe('nieznana-platnosc')
    expect(await sprawyZamowienia(payload, z.id)).toHaveLength(0)
  })

  it('zwrot sesji sklepu bez transakcji z id sesji — zamówienie z metadata.zamowienieId', async () => {
    const z = await zamowienieSierota()
    await warunkowaZmianaStatusu(payload, z.id, 'oczekuje-na-platnosc', 'oplacone')
    sesjaDlaPlatnosci('cs_test_sklep_zwrot', {
      client_reference_id: String(z.id),
      metadata: { zamowienieId: String(z.id) },
    })
    const odp = await wyslij(zwrotPlatnosci('pi_sklep'))
    expect(odp.tresc.sprawa).toBe('odnotowano')
    expect((await ostatniaSprawa(z.id))?.powod).toBe('zwrot')
  })
})

describe('pulpit', () => {
  it('zwrot opłaconego zamówienia jest na pulpicie, dopóki sprzedawca nie rozstrzygnie sprawy', async () => {
    const { zamowienie: z, idSesji } = await zamowienieStripe()
    await warunkowaZmianaStatusu(payload, z.id, 'oczekuje-na-platnosc', 'oplacone')
    sesjaDlaPlatnosci(idSesji)
    await wyslij({
      type: 'charge.refunded',
      data: {
        object: {
          object: 'charge',
          id: 'ch_pulpit',
          payment_intent: 'pi_pulpit',
          amount: KWOTA,
          amount_refunded: KWOTA,
          refunded: true,
          currency: 'pln',
        },
      },
    })
    const przed = await pobierzPlatnosciDoSprawdzenia(payload, 1000)
    expect(przed.lista.map((p) => p.id)).toContain(z.id)
    const sprawa = await ostatniaSprawa(z.id)
    await payload.update({
      collection: 'sprawy-platnosci',
      id: sprawa!.id,
      data: { rozstrzygnieta: true },
      overrideAccess: true,
    })
    const po = await pobierzPlatnosciDoSprawdzenia(payload, 1000)
    expect(po.lista.map((p) => p.id)).not.toContain(z.id)
    expect((await zamowienie(z.id)).status).toBe('oplacone')
  })
})
