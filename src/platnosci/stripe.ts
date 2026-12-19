/**
 * Stripe Checkout Session: klient płaci na stronie Stripe (karta, BLIK, Przelewy24 — zależnie od metod
 * włączonych w panelu Stripe dla PLN), więc sklep nie ma własnego formularza karty.
 *
 * - Włącza się tylko z kompletem kluczy: `STRIPE_SECRET_KEY` i `STRIPE_WEBHOOK_SECRET`.
 *   Bez nich nie ma go na liście dostawców, a webhook odpowiada 404.
 * - Pozycje i kwoty pochodzą z serwera; w `client_reference_id` i metadanych (sesji i płatności)
 *   jest tylko id zamówienia. Webhook czyta je wyłącznie z `metadata.zamowienieId`
 *   (`idZamowieniaZSesji`) — `client_reference_id` Payment Linku ustawia kupujący.
 * - Webhook: `checkout.session.completed` (gdy `payment_status === 'paid'`),
 *   `checkout.session.async_payment_succeeded` → opłacona; `async_payment_failed` → nieudana;
 *   `checkout.session.expired` → wygasła. Podpis `Stripe-Signature` sprawdzany zawsze; niezgodny
 *   podpis przy obecnym nagłówku rzuca `OdrzuconyWebhook` z przyczyną (log i ostrzeżenie sprzedawcy).
 *   Zdarzenie bez `data.object` (format „Thin” zamiast „Snapshot”) — też `OdrzuconyWebhook`.
 * - Zwroty i spory (`charge.refunded`, `refund.failed`, `charge.dispute.created`) → zdarzenie
 *   „do wyjaśnienia”: stan zamówienia bez zmian, znacznik i e-mail do sprzedawcy. Sesję płatności
 *   ustalamy po `payment_intent` (zapytanie do API; błąd → 500 i Stripe ponowi).
 * - `sprawdzPlatnosc` czyta stan sesji (porządki zamówień czekających ponad dobę),
 *   `zamknijPlatnosc` wygasza otwartą sesję (anulowanie albo ręczne opłacenie zamówienia).
 */
import Stripe from 'stripe'

import {
  OdrzuconyWebhook,
  type DostawcaPlatnosci,
  type ZdarzenieDoWyjasnienia,
  type ZdarzeniePlatnosci,
} from './typy'

const kluczTajny = (): string => process.env.STRIPE_SECRET_KEY?.trim() ?? ''
const sekretWebhooka = (): string => process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? ''

/**
 * Wersja API, na której kod był sprawdzany (ta sama, którą SDK stripe 18.5.0 ma wbudowaną). Jawnie,
 * żeby zmiana domyślnej wersji konta w panelu Stripe nie zmieniła kształtu odpowiedzi API. Zdarzenia
 * webhooka przychodzą w wersji ustawionej przy endpoincie w panelu Stripe — instrukcja każe wybrać tę.
 */
export const WERSJA_API_STRIPE = '2025-08-27.basil' as const

/**
 * Limit czasu zapytania do API Stripe i liczba ponowień przy błędach sieci (Stripe ponawia
 * bezpiecznie: zapytania tworzące mają klucz idempotencji). Bez limitu zawieszone połączenie
 * trzymałoby klienta przy składaniu zamówienia do 80 s.
 */
export const OPCJE_KLIENTA_STRIPE = {
  apiVersion: WERSJA_API_STRIPE,
  timeout: 20_000,
  maxNetworkRetries: 2,
} as const

/**
 * Zamknięcie sesji bywa wołane w trakcie zapisu zamówienia (anulowanie, ręczne opłacenie) — krótszy
 * limit, żeby wolne API nie trzymało blokady bazy. Niepowodzenie tylko loguje (`zamykaniePlatnosci.ts`).
 */
const OPCJE_ZAMKNIECIA = { timeout: 5_000, maxNetworkRetries: 1 } as const

let klient: { klucz: string; stripe: Stripe } | null = null

/** Klient API dla bieżącego klucza (jeden na proces; testy podmieniają na nim metody atrapami). */
export function klientStripe(): Stripe {
  const klucz = kluczTajny()
  if (!klient || klient.klucz !== klucz) {
    klient = { klucz, stripe: new Stripe(klucz, OPCJE_KLIENTA_STRIPE) }
  }
  return klient.stripe
}

/** Przyczyna odrzucenia podpisu po polsku, bez treści żądania i sekretu (do logu i e-maila). */
function przyczynaOdrzucenia(blad: unknown): string {
  const komunikat = blad instanceof Error ? blad.message : ''
  if (/timestamp/i.test(komunikat)) {
    return 'znacznik czasu podpisu poza tolerancją (zegar serwera albo stare zdarzenie)'
  }
  if (/no signatures found/i.test(komunikat)) {
    return 'podpis niezgodny z STRIPE_WEBHOOK_SECRET (inny sekret endpointu w panelu Stripe albo zmienione ciało żądania)'
  }
  if (/header/i.test(komunikat)) return 'nieczytelny nagłówek Stripe-Signature'
  return 'nie udało się zweryfikować podpisu Stripe'
}

/**
 * Id zamówienia sklepu z sesji Checkout — tylko z `metadata.zamowienieId`, które sklep ustawia sam
 * (`rozpocznij`). `client_reference_id` w Payment Linku ustawia kupujący parametrem adresu, więc
 * nie wskazuje zamówienia: gdy jest, a metadanych sklepu brak albo mają inne id — sesja nie jest
 * nasza (`null`), żeby płatność spoza sklepu nie przypięła się do cudzego zamówienia.
 */
export function idZamowieniaZSesji(
  sesja: Pick<Stripe.Checkout.Session, 'client_reference_id' | 'metadata'>,
): string | null {
  const zMetadanych = sesja.metadata?.zamowienieId || null
  if (!zMetadanych) return null
  if (sesja.client_reference_id != null && sesja.client_reference_id !== zMetadanych) return null
  return zMetadanych
}

function zSesji(
  rodzaj: 'oplacona' | 'nieudana' | 'wygasla',
  sesja: Stripe.Checkout.Session,
  idZdarzenia: string,
): ZdarzeniePlatnosci {
  const idZamowienia = idZamowieniaZSesji(sesja)
  return {
    rodzaj,
    idPlatnosci: sesja.id,
    kwotaGrosze: typeof sesja.amount_total === 'number' ? sesja.amount_total : null,
    waluta: sesja.currency ? sesja.currency.toUpperCase() : null,
    idZdarzenia,
    idZamowienia,
    // Sesja bez naszego id zamówienia w metadanych (Payment Link, inna integracja na tym koncie)
    // — nie nasza, chyba że webhook znajdzie transakcję po id sesji (sesje sklepu mają oba pola).
    obca: !idZamowienia,
  }
}

type IdLubObiekt = string | { id: string } | null | undefined
const idObiektu = (w: IdLubObiekt): string | null => (typeof w === 'string' ? w : (w?.id ?? null))

/**
 * Sesja Checkout tej płatności (po `payment_intent`). Zwroty i spory dotyczą płatności, a sklep
 * zna tylko id sesji. Błąd API rzuca — webhook odpowie 500 i Stripe ponowi zdarzenie.
 */
async function sesjaPlatnosci(
  platnosc: IdLubObiekt,
): Promise<{ idPlatnosci: string | null; idZamowienia: string | null }> {
  const id = idObiektu(platnosc)
  if (!id) return { idPlatnosci: null, idZamowienia: null }
  const lista = await klientStripe().checkout.sessions.list({ payment_intent: id, limit: 1 })
  const sesja = lista.data[0]
  return {
    idPlatnosci: sesja?.id ?? null,
    idZamowienia: sesja ? idZamowieniaZSesji(sesja) : null,
  }
}

const formatDaty = new Intl.DateTimeFormat('pl-PL', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'Europe/Warsaw',
})

async function doWyjasnienia(
  powod: ZdarzenieDoWyjasnienia['powod'],
  idZdarzenia: string,
  platnosc: IdLubObiekt,
  kwotaGrosze: number,
  waluta: string,
  szczegoly: string[],
): Promise<ZdarzenieDoWyjasnienia> {
  const sesja = await sesjaPlatnosci(platnosc)
  return {
    rodzaj: 'do-wyjasnienia',
    powod,
    idZdarzenia,
    ...sesja,
    kwotaGrosze,
    waluta: waluta.toUpperCase(),
    szczegoly,
  }
}

function zwrot(zdarzenie: Stripe.ChargeRefundedEvent): Promise<ZdarzenieDoWyjasnienia> {
  const platnosc = zdarzenie.data.object
  return doWyjasnienia(
    'zwrot',
    zdarzenie.id,
    platnosc.payment_intent,
    platnosc.amount_refunded,
    platnosc.currency,
    [
      platnosc.refunded
        ? 'Stripe zwrócił klientowi całą płatność.'
        : 'Stripe zwrócił klientowi część płatności (podana kwota to suma zwrotów).',
      'Sklep nie zmienił stanu zamówienia. Jeśli zamówienie nie będzie realizowane, anuluj je w panelu.',
    ],
  )
}

function nieudanyZwrot(zdarzenie: Stripe.RefundFailedEvent): Promise<ZdarzenieDoWyjasnienia> {
  const zwrotStripe = zdarzenie.data.object
  return doWyjasnienia(
    'zwrot-nieudany',
    zdarzenie.id,
    zwrotStripe.payment_intent,
    zwrotStripe.amount,
    zwrotStripe.currency,
    [
      `Zwrot NIE dotarł do klienta${zwrotStripe.failure_reason ? ` (powód u Stripe: ${zwrotStripe.failure_reason})` : ''}.`,
      'Pieniądze wróciły na saldo Stripe. Skontaktuj się z klientem i oddaj je inną drogą.',
    ],
  )
}

function spor(zdarzenie: Stripe.ChargeDisputeCreatedEvent): Promise<ZdarzenieDoWyjasnienia> {
  const sporStripe = zdarzenie.data.object
  const termin = sporStripe.evidence_details?.due_by
  return doWyjasnienia(
    'spor',
    zdarzenie.id,
    sporStripe.payment_intent,
    sporStripe.amount,
    sporStripe.currency,
    [
      `Klient zakwestionował płatność w swoim banku (powód u Stripe: ${sporStripe.reason}).`,
      termin
        ? `Dowody (np. potwierdzenie wysyłki) wyślij w panelu Stripe do ${formatDaty.format(new Date(termin * 1000))}.`
        : 'Sprawdź termin na dowody w panelu Stripe.',
      'Bez odpowiedzi w terminie spór przepada, a kwota zostaje zabrana z salda Stripe.',
    ],
  )
}

export const dostawcaStripe: DostawcaPlatnosci = {
  id: 'stripe',
  nazwa: 'Karta, BLIK lub Przelewy24',
  opis: 'Zapłacisz na bezpiecznej stronie Stripe. Po płatności wrócisz do sklepu.',
  czySkonfigurowany: () => kluczTajny().length > 0 && sekretWebhooka().length > 0,

  async rozpocznij(z) {
    const waluta = z.waluta.toLowerCase()
    const pozycje: Stripe.Checkout.SessionCreateParams.LineItem[] = z.pozycje.map((p) => ({
      quantity: p.ilosc,
      price_data: {
        currency: waluta,
        unit_amount: p.cenaJednostkowaGrosze,
        product_data: { name: p.nazwa.slice(0, 250) },
      },
    }))
    if (z.dostawa.cenaGrosze > 0) {
      pozycje.push({
        quantity: 1,
        price_data: {
          currency: waluta,
          unit_amount: z.dostawa.cenaGrosze,
          product_data: { name: `Dostawa: ${z.dostawa.nazwa}`.slice(0, 250) },
        },
      })
    }
    const suma = pozycje.reduce(
      (s, p) => s + (p.price_data?.unit_amount ?? 0) * (p.quantity ?? 0),
      0,
    )
    if (suma !== z.kwotaGrosze) {
      throw new Error(`Stripe: suma pozycji ${suma} różni się od kwoty zamówienia ${z.kwotaGrosze}`)
    }

    const metadane = { zamowienieId: String(z.id) }
    const sesja = await klientStripe().checkout.sessions.create(
      {
        mode: 'payment',
        line_items: pozycje,
        customer_email: z.email,
        client_reference_id: String(z.id),
        metadata: metadane,
        payment_intent_data: { metadata: metadane },
        locale: 'pl',
        success_url: z.adresPowrotu,
        cancel_url: z.adresAnulowania,
      },
      { idempotencyKey: kluczIdempotencjiStripe(z.id, z.kluczIdempotencji) },
    )
    if (!sesja.url) throw new Error('Stripe nie zwrócił adresu strony płatności')
    return { rodzaj: 'przekierowanie', adres: sesja.url, idPlatnosci: sesja.id }
  },

  async zweryfikujWebhook(surowe, naglowki) {
    const podpis = naglowki.get('stripe-signature')
    if (!podpis || !sekretWebhooka()) return null
    let zdarzenie: Stripe.Event
    try {
      zdarzenie = await klientStripe().webhooks.constructEventAsync(
        surowe,
        podpis,
        sekretWebhooka(),
      )
    } catch (blad) {
      // Nagłówek jest, a podpis się nie zgadza: najczęściej zły sekret — obsługa ostrzeże sprzedawcę.
      throw new OdrzuconyWebhook(przyczynaOdrzucenia(blad))
    }
    // Format „Thin” (domyślny w nowym panelu Stripe) nie ma `data.object` — kod czyta tylko „Snapshot”.
    if (!(zdarzenie as { data?: { object?: unknown } }).data?.object) {
      throw new OdrzuconyWebhook(
        `zdarzenie ${String(zdarzenie.type)} bez danych obiektu — w panelu Stripe ustaw dla endpointu format zdarzeń „Snapshot”`,
        'format',
      )
    }
    switch (zdarzenie.type) {
      case 'checkout.session.completed': {
        const sesja = zdarzenie.data.object
        // Metody asynchroniczne (np. przelew) kończą sesję jako 'unpaid' — czekamy na async_payment_*.
        if (sesja.payment_status !== 'paid') {
          return {
            rodzaj: 'inne',
            idZdarzenia: zdarzenie.id,
            typ: `${zdarzenie.type}:${sesja.payment_status}`,
          }
        }
        return zSesji('oplacona', sesja, zdarzenie.id)
      }
      case 'checkout.session.async_payment_succeeded':
        return zSesji('oplacona', zdarzenie.data.object, zdarzenie.id)
      case 'checkout.session.async_payment_failed':
        return zSesji('nieudana', zdarzenie.data.object, zdarzenie.id)
      case 'checkout.session.expired':
        return zSesji('wygasla', zdarzenie.data.object, zdarzenie.id)
      case 'charge.refunded':
        return zwrot(zdarzenie)
      case 'refund.failed':
        return nieudanyZwrot(zdarzenie)
      case 'charge.dispute.created':
        return spor(zdarzenie)
      default:
        return { rodzaj: 'inne', idZdarzenia: zdarzenie.id, typ: zdarzenie.type }
    }
  },

  async sprawdzPlatnosc(idPlatnosci) {
    const sesja = await klientStripe().checkout.sessions.retrieve(idPlatnosci)
    if (sesja.payment_status === 'paid' || sesja.payment_status === 'no_payment_required') {
      return 'oplacona'
    }
    return sesja.status === 'expired' ? 'wygasla' : 'otwarta'
  },

  async zamknijPlatnosc(idPlatnosci) {
    try {
      await klientStripe().checkout.sessions.expire(idPlatnosci, {}, OPCJE_ZAMKNIECIA)
      return 'zamknieta'
    } catch (blad) {
      if (!(blad instanceof Stripe.errors.StripeInvalidRequestError)) throw blad
      // Stripe wygasza tylko sesję „open”. Inny błąd żądania (np. nieznana sesja, inny klucz) rzuca.
      const sesja = await klientStripe().checkout.sessions.retrieve(
        idPlatnosci,
        {},
        OPCJE_ZAMKNIECIA,
      )
      if (sesja.status !== 'open') return 'nie-otwarta'
      throw blad
    }
  },
}

/**
 * Klucz idempotencji sesji: id zamówienia + klucz próby zamówienia z przeglądarki. Samo
 * `zamowienie-<id>` powtarza się po wyczyszczeniu bazy albo odtworzeniu kopii — Stripe pamięta klucz
 * dobę i odrzuciłby nową sesję z innymi pozycjami (502 przy składaniu zamówienia).
 */
export function kluczIdempotencjiStripe(
  idZamowienia: string | number,
  kluczProby?: string | null,
): string {
  return kluczProby ? `zamowienie-${idZamowienia}-${kluczProby}` : `zamowienie-${idZamowienia}`
}
