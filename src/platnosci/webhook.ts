/**
 * Webhook dostawcy: `POST /api/platnosci/<dostawca>/webhook`.
 * Surowe ciało → weryfikacja podpisu przez dostawcę → transakcja po identyfikatorze płatności →
 * porównanie kwoty i waluty → jednorazowe przejście `oczekuje-na-platnosc → oplacone`.
 *
 * Kody odpowiedzi: 404 nieznany/nieskonfigurowany dostawca lub nieznana płatność (200, gdy dostawca
 * oznaczył płatność jako obcą — bez id zamówienia sklepu); 400 zły podpis albo format zdarzenia
 * (przy obecnym nagłówku: log z przyczyną i e-mail do sprzedawcy najwyżej raz na godzinę);
 * 409 kwota lub waluta niezgodna z zapisaną (sprawa „płatność do sprawdzenia” i e-mail do sprzedawcy);
 * 500 coś do ponowienia — skutki opłacenia niedokończone, wyścig przy przejściu, nieodnotowana wpłata
 * po anulowaniu (dostawca ponawia, powtórka dokańcza); 200 przyjęte (także powtórka bez zmian w bazie).
 * Zwroty i spory (`do-wyjasnienia`) oraz druga wpłata po ręcznym opłaceniu: stan zamówienia bez zmian,
 * sprawa „płatność do sprawdzenia” i e-mail (`./sprawyPoPlatnosci.ts`).
 */
import type { Endpoint, Payload, PayloadRequest } from 'payload'

import { dopiszHistorie } from '@/collections/Zamowienia/historia'
import { formatujCene } from '@/lib/sklep/waluta'
import { wyslijAlarmDoSprzedawcy } from '@/lib/zamowienie/poczta'
import { skutkiZmianyStanu } from '@/lib/zamowienie/poZmianieStanu'
import { zwolnijKoszyk } from '@/lib/zamowienie/zajecieKoszyka'
import { zwolnijUzycieKodu } from '@/lib/kody/uzycie'
import type { Transaction } from '@/payload-types'
import { oznaczDoWyjasnienia } from './doWyjasnienia'
import { oznaczOplaconePrzezDostawce, warunkowaZmianaStatusu } from './przejscieStanu'
import { znajdzDostawce } from './rejestr'
import { odnotujSprawePoPlatnosci, sprawdzDrugaWplate } from './sprawyPoPlatnosci'
import { odnotujWplatePoAnulowaniu } from './wplataPoAnulowaniu'
import { OdrzuconyWebhook, type DostawcaPlatnosci, type ZdarzeniePlatnosci } from './typy'

export const MAKS_ROZMIAR_WEBHOOKA = 1024 * 1024

export interface OdpowiedzWebhooka {
  status: number
  tresc: Record<string, unknown>
}

const idZ = (w: unknown): number | string | null => {
  if (typeof w === 'number' || typeof w === 'string') return w
  if (w && typeof w === 'object' && 'id' in w) return (w as { id: number | string }).id
  return null
}

type ZdarzenieZPlatnoscia = Extract<
  ZdarzeniePlatnosci,
  { rodzaj: 'oplacona' | 'nieudana' | 'wygasla' }
>

/**
 * Transakcja po identyfikatorze płatności; awaryjnie po id zamówienia, gdy zapis identyfikatora
 * po starcie płatności się nie udał (transakcja tego dostawcy bez `idPlatnosci`). Wtedy go uzupełnia.
 */
async function znajdzTransakcje(
  payload: Payload,
  dostawca: DostawcaPlatnosci,
  zdarzenie: ZdarzenieZPlatnoscia,
): Promise<Transaction | undefined> {
  const poPlatnosci = await payload.find({
    collection: 'transactions',
    where: {
      and: [
        { idPlatnosci: { equals: zdarzenie.idPlatnosci } },
        { dostawca: { equals: dostawca.id } },
      ],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (poPlatnosci.docs[0]) return poPlatnosci.docs[0]
  if (!zdarzenie.idZamowienia) return undefined

  const poZamowieniu = await payload.find({
    collection: 'transactions',
    where: {
      and: [
        { order: { equals: zdarzenie.idZamowienia } },
        { dostawca: { equals: dostawca.id } },
        { idPlatnosci: { exists: false } },
      ],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const sierota = poZamowieniu.docs[0]
  if (!sierota) return undefined
  payload.logger.warn({
    msg: `Webhook ${dostawca.id}: uzupełniam brakujący identyfikator płatności ${zdarzenie.idPlatnosci} transakcji ${sierota.id}.`,
  })
  return payload.update({
    collection: 'transactions',
    id: sierota.id,
    data: { idPlatnosci: zdarzenie.idPlatnosci },
    overrideAccess: true,
    depth: 0,
  })
}

/** Płatność nieudana lub wygasła: transakcja zamknięta, zamówienie anulowane, koszyk wolny do ponowienia. */
async function zamknijNieoplacone(
  payload: Payload,
  transakcja: Transaction,
  zamowienieId: number | string,
  rodzaj: 'nieudana' | 'wygasla',
): Promise<void> {
  await payload.update({
    collection: 'transactions',
    where: { and: [{ id: { equals: transakcja.id } }, { status: { equals: 'pending' } }] },
    data: { status: rodzaj === 'nieudana' ? 'failed' : 'expired' },
    overrideAccess: true,
    depth: 0,
  })
  const anulowano = await warunkowaZmianaStatusu(
    payload,
    zamowienieId,
    'oczekuje-na-platnosc',
    'anulowane',
  )
  if (!anulowano) return
  const zapisane = await dopiszHistorie(payload, zamowienieId, {
    z: 'oczekuje-na-platnosc',
    na: 'anulowane',
    kto: `dostawca płatności (płatność ${rodzaj === 'nieudana' ? 'nieudana' : 'wygasła'})`,
    zrodlo: 'dostawca',
  })
  const koszykId = idZ(transakcja.cart)
  if (koszykId != null) await zwolnijKoszyk(payload, koszykId)
  await zwolnijUzycieKodu(payload, zamowienieId)
  // Te same skutki co przy anulowaniu w panelu (e-mail do klienta); koszyk jest już wolny.
  const zamowienie =
    zapisane ??
    (await payload.findByID({
      collection: 'orders',
      id: zamowienieId,
      depth: 0,
      overrideAccess: true,
    }))
  await skutkiZmianyStanu(payload, zamowienie, 'oczekuje-na-platnosc', 'anulowane')
}

/**
 * Najwyżej jeden e-mail na godzinę, dostawcę i rodzaj odrzucenia (w tym procesie). Zły podpis i zły
 * format mają osobne okna: zmyślone żądanie z byle jakim nagłówkiem podpisu (każdy może je wysłać)
 * nie może stłumić ostrzeżenia o prawdziwym zdarzeniu w złym formacie.
 */
const ODSTEP_ALARMU_PODPISU_MS = 60 * 60 * 1000
const ostatniAlarmPodpisu = new Map<string, number>()

/** Do testów: zapomina, kiedy wysłano ostatnie ostrzeżenie. */
export function wyzerujAlarmPodpisu(): void {
  ostatniAlarmPodpisu.clear()
}

/**
 * Podpis z nagłówkiem, który się nie zgadza: log błędu z przyczyną (bez treści żądania i sekretów)
 * i e-mail do sprzedawcy. Najczęstszy powód to zły sekret webhooka — wtedy żadna płatność online
 * nie zmienia stanu zamówienia, a klienci płacą.
 */
async function zglosOdrzuconyPodpis(
  payload: Payload,
  dostawca: DostawcaPlatnosci,
  odrzucenie: OdrzuconyWebhook,
): Promise<void> {
  const { przyczyna } = odrzucenie
  if (odrzucenie.rodzaj === 'format') {
    await zglosZlyFormat(payload, dostawca, przyczyna)
    return
  }
  payload.logger.error({
    msg: `Webhook ${dostawca.id}: odrzucony podpis — płatności online nie zmieniają stanu zamówień. Sprawdź sekret webhooka.`,
    przyczyna,
  })
  if (!czasNaAlarm(dostawca.id, 'podpis')) return
  await wyslijAlarmDoSprzedawcy(
    payload,
    `Webhook płatności odrzucany (${dostawca.id}) – sprawdź sekret`,
    [
      `Sklep odrzuca powiadomienia od operatora płatności (${dostawca.id}), bo ich podpis się nie zgadza.`,
      `Przyczyna: ${przyczyna}.`,
      '',
      'Dopóki to trwa, zamówienia opłacone online zostają w stanie „Czeka na płatność”, choć klienci',
      'mogli już zapłacić. Sprawdź sekret webhooka w pliku .env sklepu i w panelu operatora płatności',
      '(musi to być sekret tego samego endpointu), a potem zamówienia czekające na płatność.',
      '',
      'Kolejne ostrzeżenie wyślemy najwcześniej za godzinę, jeśli problem nie zniknie.',
    ],
  )
}

/**
 * `true` (i zapamiętuje chwilę), gdy od ostatniego ostrzeżenia tego rodzaju dla dostawcy minęła
 * godzina.
 */
function czasNaAlarm(idDostawcy: string, rodzaj: OdrzuconyWebhook['rodzaj']): boolean {
  const klucz = `${idDostawcy}:${rodzaj}`
  const teraz = Date.now()
  if (teraz - (ostatniAlarmPodpisu.get(klucz) ?? 0) < ODSTEP_ALARMU_PODPISU_MS) return false
  ostatniAlarmPodpisu.set(klucz, teraz)
  return true
}

/**
 * Podpis poprawny, ale zdarzenie w formacie, którego sklep nie czyta (Stripe „Thin” zamiast
 * „Snapshot”): bez poprawki w panelu operatora żadna płatność online nie zmieni stanu zamówienia.
 */
async function zglosZlyFormat(
  payload: Payload,
  dostawca: DostawcaPlatnosci,
  przyczyna: string,
): Promise<void> {
  payload.logger.error({
    msg: `Webhook ${dostawca.id}: zdarzenie w nieobsługiwanym formacie — płatności online nie zmieniają stanu zamówień.`,
    przyczyna,
  })
  if (!czasNaAlarm(dostawca.id, 'format')) return
  await wyslijAlarmDoSprzedawcy(
    payload,
    `Webhook płatności w złym formacie (${dostawca.id}) – sprawdź ustawienia`,
    [
      `Sklep dostaje od operatora płatności (${dostawca.id}) powiadomienia, których nie umie odczytać.`,
      `Przyczyna: ${przyczyna}.`,
      '',
      'Dopóki to trwa, zamówienia opłacone online zostają w stanie „Czeka na płatność”.',
      'Popraw ustawienia endpointu w panelu operatora płatności, a potem sprawdź zamówienia czekające na płatność.',
      '',
      'Kolejne ostrzeżenie wyślemy najwcześniej za godzinę, jeśli problem nie zniknie.',
    ],
  )
}

/**
 * Kwota lub waluta od dostawcy nie zgadza się z zamówieniem: zamówienie zostaje nieopłacone, ale
 * sprawa nie może zniknąć w logu — wpis „płatność do sprawdzenia” i e-mail do sprzedawcy
 * (jeden na płatność i kwotę; powtórki tego samego zdarzenia go nie powtarzają).
 */
async function zglosNiezgodnaKwote(
  payload: Payload,
  dostawca: DostawcaPlatnosci,
  zamowienieId: number | string,
  zdarzenie: ZdarzenieZPlatnoscia,
  transakcja: Transaction,
): Promise<void> {
  try {
    // Numer do e-maila PRZED zapisem sprawy: błąd odczytu po zapisie sprawy zamieniłby ponowienie
    // przez dostawcę w „powtórkę” i e-mail nie wyszedłby nigdy. Odpowiedź i tak 409 — dostawca ponowi.
    const zamowienie = await payload.findByID({
      collection: 'orders',
      id: zamowienieId,
      depth: 0,
      overrideAccess: true,
      select: { numer: true },
    })
    const numer = zamowienie.numer ?? String(zamowienieId)
    const nowa = await oznaczDoWyjasnienia(payload, zamowienieId, {
      powod: 'kwota-niezgodna',
      dostawca: dostawca.id,
      idPlatnosci: zdarzenie.idPlatnosci,
      kwotaGrosze: zdarzenie.kwotaGrosze,
      waluta: zdarzenie.waluta,
    })
    if (!nowa) return
    await wyslijAlarmDoSprzedawcy(payload, `Płatność do sprawdzenia: zamówienie ${numer}`, [
      `Operator płatności (${dostawca.id}) potwierdził płatność za zamówienie ${numer}, ale kwota lub waluta`,
      'nie zgadza się z zamówieniem. Zamówienie NIE zostało opłacone automatycznie.',
      '',
      `W zamówieniu: ${formatujCene(transakcja.amount ?? 0)} (${transakcja.currency ?? '—'})`,
      `Od operatora: ${zdarzenie.kwotaGrosze == null ? '—' : formatujCene(zdarzenie.kwotaGrosze)} (${zdarzenie.waluta ?? '—'})`,
      `Id płatności: ${zdarzenie.idPlatnosci}`,
      '',
      'Sprawdź płatność w panelu operatora. Jeśli pieniądze są poprawne, oznacz zamówienie jako',
      'opłacone w panelu sklepu; jeśli nie — zwróć je klientowi i anuluj zamówienie.',
    ])
  } catch (e) {
    payload.logger.error({
      err: e,
      msg: `Webhook ${dostawca.id}: nie odnotowano „płatność do sprawdzenia” dla płatności ${zdarzenie.idPlatnosci} (odczyt zamówienia albo zapis sprawy); czekam na ponowienie przez dostawcę.`,
    })
  }
}

export async function obsluzWebhook(
  payload: Payload,
  idDostawcy: string,
  surowe: string,
  naglowki: Headers,
): Promise<OdpowiedzWebhooka> {
  const dostawca = znajdzDostawce(idDostawcy)
  if (!dostawca?.zweryfikujWebhook) return { status: 404, tresc: { blad: 'Nie znaleziono.' } }
  if (Buffer.byteLength(surowe, 'utf8') > MAKS_ROZMIAR_WEBHOOKA)
    return { status: 413, tresc: { blad: 'Za duże.' } }

  let zdarzenie: ZdarzeniePlatnosci | null
  try {
    zdarzenie = await dostawca.zweryfikujWebhook(surowe, naglowki)
  } catch (e) {
    if (!(e instanceof OdrzuconyWebhook)) throw e
    await zglosOdrzuconyPodpis(payload, dostawca, e)
    return {
      status: 400,
      tresc: { blad: e.rodzaj === 'format' ? 'Nieobsługiwany format.' : 'Nieprawidłowy podpis.' },
    }
  }
  if (!zdarzenie) {
    payload.logger.warn({ msg: `Webhook ${dostawca.id}: odrzucony — brak lub zły podpis.` })
    return { status: 400, tresc: { blad: 'Nieprawidłowy podpis.' } }
  }
  if (zdarzenie.rodzaj === 'inne') {
    return { status: 200, tresc: { przyjeto: true, zignorowano: zdarzenie.typ } }
  }
  if (zdarzenie.rodzaj === 'do-wyjasnienia') {
    // Zwrot albo spór: stan zamówienia bez zmian; błąd zapisu sprawy → 500 (dostawca ponowi).
    const sprawa = await odnotujSprawePoPlatnosci(payload, dostawca, zdarzenie)
    return { status: 200, tresc: { przyjeto: true, sprawa } }
  }

  const transakcja = await znajdzTransakcje(payload, dostawca, zdarzenie)
  const zamowienieId = idZ(transakcja?.order)
  if (!transakcja || zamowienieId == null) {
    if (zdarzenie.obca) {
      // Płatność spoza sklepu na tym samym koncie (np. Payment Link): 200, żeby nie była ponawiana.
      payload.logger.info({
        msg: `Webhook ${dostawca.id}: płatność ${zdarzenie.idPlatnosci} bez zamówienia sklepu — pominięta.`,
      })
      return { status: 200, tresc: { przyjeto: true, zignorowano: 'platnosc-spoza-sklepu' } }
    }
    payload.logger.warn({
      msg: `Webhook ${dostawca.id}: nieznana płatność ${zdarzenie.idPlatnosci}.`,
    })
    return { status: 404, tresc: { blad: 'Nieznana płatność.' } }
  }

  if (zdarzenie.rodzaj === 'nieudana' || zdarzenie.rodzaj === 'wygasla') {
    await zamknijNieoplacone(payload, transakcja, zamowienieId, zdarzenie.rodzaj)
    return { status: 200, tresc: { przyjeto: true } }
  }

  const walutaZgodna =
    (zdarzenie.waluta ?? '').toUpperCase() === (transakcja.currency ?? '').toUpperCase()
  if (zdarzenie.kwotaGrosze !== transakcja.amount || !walutaZgodna) {
    payload.logger.error({
      msg: `Webhook ${dostawca.id}: kwota lub waluta niezgodna dla płatności ${zdarzenie.idPlatnosci} — zamówienie NIE zostało opłacone.`,
      oczekiwano: { kwota: transakcja.amount, waluta: transakcja.currency },
      otrzymano: { kwota: zdarzenie.kwotaGrosze, waluta: zdarzenie.waluta },
    })
    await zglosNiezgodnaKwote(payload, dostawca, zamowienieId, zdarzenie, transakcja)
    return { status: 409, tresc: { blad: 'Niezgodna kwota lub waluta.' } }
  }

  const przejscie = await oznaczOplaconePrzezDostawce(payload, {
    zamowienieId,
    dostawca: dostawca.id,
    idPlatnosci: zdarzenie.idPlatnosci,
  })
  if (przejscie === 'brak-zamowienia')
    return { status: 404, tresc: { blad: 'Nieznane zamówienie.' } }
  if (przejscie === 'skutki-zalegle' || przejscie === 'wyscig') {
    // 5xx: dostawca ponowi webhook, a powtórka dokończy skutki albo przejście (bez podwójnych e-maili).
    payload.logger.error({
      msg: `Webhook ${dostawca.id}: płatność ${zdarzenie.idPlatnosci} — ${przejscie === 'wyscig' ? 'przejście stanu nie trafiło (wyścig)' : 'skutki opłacenia niedokończone'}; czekam na ponowienie przez dostawcę.`,
    })
    return { status: 500, tresc: { blad: 'Spróbuj ponownie.', przejscie } }
  }
  if (przejscie === 'niedozwolone') {
    // Anulowane zamówienie: znacznik na zamówieniu + transakcja „succeeded” + e-mail do sprzedawcy (A-06).
    let odnotowano: boolean
    try {
      odnotowano = await odnotujWplatePoAnulowaniu(payload, {
        zamowienieId,
        transakcja,
        dostawca: dostawca.id,
        idPlatnosci: zdarzenie.idPlatnosci,
        kwotaGrosze: zdarzenie.kwotaGrosze ?? transakcja.amount ?? 0,
        waluta: zdarzenie.waluta ?? transakcja.currency ?? '',
      })
    } catch (e) {
      // Znacznika nie zapisano: wpłata nie może zniknąć bez śladu — dostawca ma ponowić.
      payload.logger.error({
        err: e,
        msg: `Webhook ${dostawca.id}: wpłata ${zdarzenie.idPlatnosci} po anulowaniu nieodnotowana; czekam na ponowienie przez dostawcę.`,
      })
      return { status: 500, tresc: { blad: 'Spróbuj ponownie.' } }
    }
    if (!odnotowano) {
      payload.logger.error({
        msg: `Webhook ${dostawca.id}: płatność ${zdarzenie.idPlatnosci} przyszła dla zamówienia, którego nie można opłacić. Sprawdź zamówienie w panelu.`,
      })
    }
    return { status: 200, tresc: { przyjeto: true, przejscie, wplataDoWyjasnienia: odnotowano } }
  }
  if (przejscie === 'juz-oplacone' && zdarzenie.rodzaj === 'oplacona') {
    // Wcześniej opłacone ręcznie w panelu: ta wpłata może być druga — nie może zniknąć bez śladu.
    if (await sprawdzDrugaWplate(payload, dostawca, zamowienieId, zdarzenie)) {
      return { status: 200, tresc: { przyjeto: true, przejscie, drugaWplata: true } }
    }
  }
  return { status: 200, tresc: { przyjeto: true, przejscie } }
}

export const endpointWebhooka: Endpoint = {
  path: '/platnosci/:dostawca/webhook',
  method: 'post',
  handler: async (req: PayloadRequest) => {
    const idDostawcy = String(req.routeParams?.dostawca ?? '')
    try {
      const dlugosc = Number(req.headers.get('content-length') ?? 0)
      if (dlugosc > MAKS_ROZMIAR_WEBHOOKA)
        return Response.json({ blad: 'Za duże.' }, { status: 413 })
      const surowe = req.text ? await req.text() : ''
      const { status, tresc } = await obsluzWebhook(req.payload, idDostawcy, surowe, req.headers)
      return Response.json(tresc, { status })
    } catch (e) {
      req.payload.logger.error({ err: e, msg: `Webhook ${idDostawcy}: błąd obsługi.` })
      return Response.json({ blad: 'Błąd serwera.' }, { status: 500 })
    }
  },
}
