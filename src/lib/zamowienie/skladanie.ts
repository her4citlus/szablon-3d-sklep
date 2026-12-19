/**
 * Składanie zamówienia (serce `POST /api/zamowienie`, docs/PLATNOSCI.md pkt 2).
 *
 * Kolejność: walidacja → koszyk z bazy i sprawdzenie, czy należy do wołającego → idempotencja →
 * wycena od nowa z rekordów → dostawa i próg → zamówienie `oczekuje-na-platnosc` → atomowe zajęcie
 * koszyka → transakcja → dostawca → e-mail.
 *
 * Odporność na błędy w połowie: przed startem płatności każdy błąd cofa zamówienie i zwalnia koszyk;
 * po starcie (płatność mogła już powstać u dostawcy) zamówienie zostaje, zapis identyfikatora płatności
 * jest ponawiany, a webhook potrafi znaleźć transakcję także po id zamówienia (`idZamowienia`).
 *
 * Komunikaty dla klienta są po polsku i bez szczegółów technicznych; szczegóły idą do logu serwera.
 */
import { ValidationError, type Payload } from 'payload'

import { checkRole } from '@/access/utilities'
import { terminWysylkiZamowienia } from '@/lib/sklep/kolejkaDruku'
import { KOMUNIKAT_KOSZYK_ZAMOWIONY } from '@/lib/sklep/zamowienie'
import { opisNapisu } from '@/lib/sklep/napis'
import { formatujCene } from '@/lib/sklep/waluta'
import { KONTEKST_ZMIANA_SYSTEMOWA } from '@/collections/Zamowienia/hooki'
import { rowneBezpiecznie } from '@/platnosci/podpis'
import { warunkowaZmianaStatusu } from '@/platnosci/przejscieStanu'
import { znajdzDostawceDoZamowienia } from '@/platnosci/rejestr'
import type { DostawcaPlatnosci, WynikRozpoczecia, ZamowienieDoZaplaty } from '@/platnosci/typy'
import { instrukcjaPrzelewu } from '@/platnosci/przelew'
import type { Cart, Order, Transaction, User } from '@/payload-types'
import { getServerSideURL } from '@/utilities/getURL'
import { zajmijUzycieKodu, zwolnijUzycieKodu } from '@/lib/kody/uzycie'
import { kodDoZamowienia, ulgaZKodu, type KodWZamowieniu } from '@/lib/kody/wycena'
import { KOMUNIKATY_KODU } from '@/lib/kody/zasady'
import { zapiszAdresKlienta } from './adresKlienta'
import { powiadomDiscordONowymZamowieniu } from './discord'
import { komunikatPrzerwy } from './urlop'
import { adresPotwierdzenia, wyslijDoSprzedawcy, wyslijPoZlozeniu } from './poczta'
import { zajmijKoszyk, zwolnijKoszyk } from './zajecieKoszyka'
import { BladKoszyka, kosztDostawy, wycenKoszyk, type PozycjaWyceniona } from './pozycje'
import {
  WZOR_KLUCZA_IDEMPOTENCJI,
  bledyZWalidacji,
  schematZamowienia,
  type BledyPol,
  type ZwalidowaneZamowienie,
} from './schemat'
import type { IdDostawcy } from './statusy'
import type { InstrukcjaPrzelewu, WynikZamowienia, ZlozoneZamowienie } from './typy'

export interface OdpowiedzZamowienia {
  status: number
  tresc: WynikZamowienia
}

const WALUTA = 'PLN' as const
const PROBY_NUMERU = 5

const blad = (status: number, komunikat: string): OdpowiedzZamowienia => ({
  status,
  tresc: { rodzaj: 'blad', komunikat, status },
})
const bledyPol = (bledy: BledyPol, komunikat = 'Popraw zaznaczone pola.'): OdpowiedzZamowienia => ({
  status: 400,
  tresc: { rodzaj: 'bledy', komunikat, bledy },
})

const KOMUNIKAT_KOSZYKA = 'Nie znaleziono koszyka. Odśwież stronę i spróbuj ponownie.'
const KOMUNIKAT_DOSTAWCY =
  'Nie udało się rozpocząć płatności. Spróbuj ponownie albo wybierz inny sposób płatności.'
const KOMUNIKAT_ZAMOWIONY = KOMUNIKAT_KOSZYK_ZAMOWIONY
/**
 * Kwota w podsumowaniu klienta różni się od wyceny serwera (np. sprzedawca zmienił cenę po wejściu
 * klienta do formularza): zamówienie nie powstaje, klient widzi nową kwotę i składa je ponownie.
 */
export const POLE_KWOTY_POKAZANEJ = 'kwotaPokazana'
export const zdanieOZmianieKwoty = (razem: number): string =>
  `Kwota zamówienia zmieniła się i wynosi teraz ${formatujCene(razem)}. Zamówienie nie zostało złożone. Sprawdź podsumowanie i kliknij „Zamawiam i płacę” jeszcze raz.`

const KOMUNIKAT_ANULOWANE =
  'To zamówienie zostało anulowane. Odśwież stronę i złóż zamówienie ponownie.'

const idZ = (w: unknown): number | string | null => {
  if (typeof w === 'number' || typeof w === 'string') return w
  if (w && typeof w === 'object' && 'id' in w) return (w as { id: number | string }).id
  return null
}

export function czyKoszykWolajacego(
  koszyk: Cart,
  sekret: string | undefined,
  uzytkownik: User | null,
): boolean {
  const wlasciciel = idZ(koszyk.customer)
  if (wlasciciel != null) return uzytkownik != null && String(uzytkownik.id) === String(wlasciciel)
  const zapisany = (koszyk as Cart & { secret?: string | null }).secret
  return Boolean(sekret && zapisany && rowneBezpiecznie(sekret, zapisany))
}

function czyKonfliktPola(blad: unknown, pole: string): boolean {
  if (!(blad instanceof ValidationError)) return false
  const bledy = (blad.data as { errors?: { path?: string }[] } | undefined)?.errors ?? []
  return bledy.some((e) => e.path === pole)
}

export function skrot(zamowienie: Order): ZlozoneZamowienie {
  return {
    id: zamowienie.id,
    numer: zamowienie.numer ?? '',
    token: zamowienie.accessToken ?? '',
    adresPotwierdzenia: adresPotwierdzenia(zamowienie),
  }
}

async function instrukcjaDla(payload: Payload, zamowienie: Order): Promise<InstrukcjaPrzelewu> {
  return instrukcjaPrzelewu(payload, {
    numer: zamowienie.numer ?? '',
    kwotaGrosze: zamowienie.amount ?? 0,
    waluta: zamowienie.currency ?? WALUTA,
  })
}

/** Odpowiedź dla zamówienia złożonego wcześniej tym samym kluczem idempotencji. */
async function odpowiedzIstniejacego(
  payload: Payload,
  zamowienie: Order,
): Promise<OdpowiedzZamowienia> {
  if (zamowienie.status === 'anulowane') return blad(409, KOMUNIKAT_ANULOWANE)
  if (zamowienie.platnosc?.dostawca === 'przelew' && zamowienie.status === 'oczekuje-na-platnosc') {
    return {
      status: 200,
      tresc: {
        rodzaj: 'instrukcja',
        zamowienie: skrot(zamowienie),
        instrukcja: await instrukcjaDla(payload, zamowienie),
      },
    }
  }
  const transakcje = await payload.find({
    collection: 'transactions',
    where: { order: { equals: zamowienie.id } },
    sort: '-createdAt',
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const adres = (transakcje.docs[0] as Transaction | undefined)?.adresPlatnosci
  if (zamowienie.status === 'oczekuje-na-platnosc' && adres) {
    return {
      status: 200,
      tresc: { rodzaj: 'przekierowanie', zamowienie: skrot(zamowienie), adres },
    }
  }
  // Już opłacone albo bez adresu płatności: klient trafia na stronę potwierdzenia.
  return {
    status: 200,
    tresc: {
      rodzaj: 'przekierowanie',
      zamowienie: skrot(zamowienie),
      adres: adresPotwierdzenia(zamowienie),
    },
  }
}

async function znajdzPoKluczu(payload: Payload, klucz: string): Promise<Order | null> {
  const wynik = await payload.find({
    collection: 'orders',
    where: { kluczIdempotencji: { equals: klucz } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return wynik.docs[0] ?? null
}

interface Wycena {
  pozycje: PozycjaWyceniona[]
  kwotaPozycji: number
  dostawa: { klucz: string; nazwa: string; cenaGrosze: number; kodPunktu: string | null }
  razem: number
  kod: KodWZamowieniu | null
}

async function wycen(
  payload: Payload,
  koszyk: Cart,
  dane: ZwalidowaneZamowienie,
): Promise<Wycena | OdpowiedzZamowienia> {
  const metody = await payload.find({
    collection: 'dostawy',
    where: { klucz: { equals: dane.dostawa.klucz } },
    limit: 1,
    depth: 0,
    overrideAccess: false,
  })
  const metoda = metody.docs[0]
  if (!metoda) return bledyPol({ 'dostawa.klucz': 'Wybierz dostępny sposób dostawy.' })
  if (metoda.wymagaPunktu && !dane.dostawa.kodPunktu) {
    return bledyPol({ 'dostawa.kodPunktu': 'Podaj kod punktu odbioru (np. paczkomatu).' })
  }

  let pozycje: PozycjaWyceniona[]
  try {
    pozycje = await wycenKoszyk(payload, koszyk)
  } catch (e) {
    if (e instanceof BladKoszyka) return blad(e.status, e.komunikat)
    throw e
  }
  const ustawienia = await payload.findGlobal({
    slug: 'ustawienia-sklepu',
    depth: 0,
    overrideAccess: true,
  })
  const kwotaPozycji = pozycje.reduce((s, p) => s + p.wartoscGrosze, 0)
  const cenaDostawyBezKodu = kosztDostawy(
    kwotaPozycji,
    metoda.cenaGrosze,
    ustawienia.darmowaDostawaOdGroszy,
  )
  // Kod na darmową dostawę: ulga liczona tu, z bazy — nic z formularza poza samym kodem.
  const ulga = await ulgaZKodu(payload, dane.kodRabatowy, {
    kwotaPozycjiGrosze: kwotaPozycji,
    idDostawy: metoda.id,
    cenaDostawyGrosze: cenaDostawyBezKodu,
  })
  if ('blad' in ulga) return bledyPol({ kodRabatowy: ulga.blad }, ulga.blad)
  const cenaDostawy = cenaDostawyBezKodu - (ulga.kod?.ulgaGrosze ?? 0)
  return {
    pozycje,
    kwotaPozycji,
    dostawa: {
      klucz: metoda.klucz,
      nazwa: metoda.nazwa,
      cenaGrosze: cenaDostawy,
      kodPunktu: metoda.wymagaPunktu ? (dane.dostawa.kodPunktu ?? null) : null,
    },
    razem: kwotaPozycji + cenaDostawy,
    kod: ulga.kod,
  }
}

async function utworzZamowienie(
  payload: Payload,
  argumenty: {
    dane: ZwalidowaneZamowienie
    koszyk: Cart
    wycena: Wycena
    dostawca: DostawcaPlatnosci
    klucz: string
    uzytkownik: User | null
  },
): Promise<Order> {
  const { dane, koszyk, wycena, dostawca, klucz, uzytkownik } = argumenty
  const teraz = new Date().toISOString()
  // Ten sam termin, który klient widział w formularzu („Zamów dziś, wyślemy około …”).
  const przewidywanaWysylka = await terminWysylkiZamowienia(
    payload,
    wycena.pozycje.reduce((suma, p) => suma + p.ilosc, 0),
  )
  const dokument = {
    status: 'oczekuje-na-platnosc' as const,
    customer:
      uzytkownik && checkRole(['customer', 'admin'], uzytkownik) ? uzytkownik.id : undefined,
    customerEmail: dane.email,
    kluczIdempotencji: klucz,
    koszyk: koszyk.id,
    items: wycena.pozycje.map((p) => ({
      product: p.produktId,
      variant: p.wariantId ?? undefined,
      quantity: p.ilosc,
      currency: WALUTA,
      nazwa: p.nazwa,
      kolor: p.kolor,
      rozmiar: p.rozmiar,
      cenaJednostkowa: p.cenaJednostkowaGrosze,
      wartosc: p.wartoscGrosze,
      napis: p.napis,
      doplataNapisu: p.napis ? p.doplataNapisuGrosze : null,
    })),
    shippingAddress: {
      firstName: dane.adres.imie,
      lastName: dane.adres.nazwisko,
      company: dane.adres.firma ?? null,
      addressLine1: dane.adres.ulica,
      postalCode: dane.adres.kodPocztowy,
      city: dane.adres.miasto,
      phone: dane.adres.telefon,
      country: 'PL',
    },
    dostawa: wycena.dostawa,
    platnosc: { dostawca: dostawca.id },
    kwotaPozycji: wycena.kwotaPozycji,
    kwotaDostawy: wycena.dostawa.cenaGrosze,
    amount: wycena.razem,
    currency: WALUTA,
    uwagi: dane.uwagi ?? null,
    kodRabatowy: kodDoZamowienia(wycena.kod),
    zgody: { regulamin: true, marketing: dane.zgody.marketing ?? false, dataZgody: teraz },
    przewidywanaWysylka,
  }

  for (let proba = 1; ; proba++) {
    try {
      return await payload.create({
        collection: 'orders',
        data: dokument,
        overrideAccess: true,
        depth: 0,
      })
    } catch (e) {
      // Dwa równoległe zamówienia mogły dostać ten sam numer — unikalny indeks odrzuca drugie.
      if (czyKonfliktPola(e, 'numer') && proba < PROBY_NUMERU) continue
      throw e
    }
  }
}

function doZaplaty(zamowienie: Order, wycena: Wycena): ZamowienieDoZaplaty {
  const sklep = getServerSideURL().replace(/\/+$/, '')
  const powrot = `${sklep}${adresPotwierdzenia(zamowienie)}`
  return {
    id: zamowienie.id,
    numer: zamowienie.numer ?? '',
    kwotaGrosze: wycena.razem,
    waluta: WALUTA,
    email: zamowienie.customerEmail ?? '',
    pozycje: wycena.pozycje.map((p) => ({
      nazwa: [p.nazwa, p.kolor, p.rozmiar, opisNapisu(p.napis)].filter(Boolean).join(' — '),
      ilosc: p.ilosc,
      cenaJednostkowaGrosze: p.cenaJednostkowaGrosze,
    })),
    dostawa: { nazwa: wycena.dostawa.nazwa, cenaGrosze: wycena.dostawa.cenaGrosze },
    adresPowrotu: powrot,
    adresAnulowania: `${powrot}${powrot.includes('?') ? '&' : '?'}anulowano=1`,
    adresSklepu: sklep,
    kluczIdempotencji: zamowienie.kluczIdempotencji ?? null,
  }
}

/**
 * Błąd przed startem płatności: usuń świeże zamówienie (bez transakcji) i zwolnij koszyk. Kroki
 * niezależne: nieudane usunięcie nie blokuje zwolnienia koszyka, a zamówienie, którego nie dało się
 * usunąć, zostaje anulowane (nie wisi jako „czeka na płatność”).
 */
async function wycofajZamowienie(payload: Payload, zamowienie: Order, koszykId: Cart['id'] | null) {
  try {
    await zwolnijUzycieKodu(payload, zamowienie.id)
    await payload.delete({ collection: 'orders', id: zamowienie.id, overrideAccess: true })
  } catch (e) {
    payload.logger.error({
      err: e,
      msg: `Nie udało się usunąć wycofywanego zamówienia ${zamowienie.numer}.`,
    })
    try {
      await warunkowaZmianaStatusu(payload, zamowienie.id, 'oczekuje-na-platnosc', 'anulowane')
    } catch (blad) {
      payload.logger.error({
        err: blad,
        msg: `Nie udało się anulować wycofywanego zamówienia ${zamowienie.numer}.`,
      })
    }
  }
  if (koszykId == null) return
  try {
    await zwolnijKoszyk(payload, koszykId)
  } catch (e) {
    payload.logger.error({
      err: e,
      msg: `Nie udało się zwolnić koszyka zamówienia ${zamowienie.numer}.`,
    })
  }
}

/** Dostawca odrzucił start płatności: transakcja nieudana, zamówienie anulowane, koszyk wolny. */
async function oznaczNieudanyStart(
  payload: Payload,
  zamowienie: Order,
  transakcja: Transaction,
  koszykId: Cart['id'],
) {
  try {
    await payload.update({
      collection: 'transactions',
      id: transakcja.id,
      data: { status: 'failed' },
      overrideAccess: true,
      depth: 0,
    })
  } catch (e) {
    // Osobno: błąd transakcji nie może zostawić zamówienia „czeka na płatność” i zajętego koszyka.
    payload.logger.error({
      err: e,
      msg: `Nie oznaczono nieudanej transakcji zamówienia ${zamowienie.numer}.`,
    })
  }
  try {
    await payload.update({
      collection: 'orders',
      id: zamowienie.id,
      data: { status: 'anulowane' },
      overrideAccess: true,
      depth: 0,
      context: { [KONTEKST_ZMIANA_SYSTEMOWA]: true },
    })
    await zwolnijUzycieKodu(payload, zamowienie.id)
    await zwolnijKoszyk(payload, koszykId)
  } catch (e) {
    payload.logger.error({
      err: e,
      msg: `Nie udało się oznaczyć nieudanego startu płatności zamówienia ${zamowienie.numer}.`,
    })
  }
}

/** Zapis z jednym ponowieniem — po starcie płatności nie wolno zgubić jej identyfikatora. */
async function zapiszZPonowieniem<T>(zapis: () => Promise<T>): Promise<T> {
  try {
    return await zapis()
  } catch {
    return zapis()
  }
}

export async function zlozZamowienieNaSerwerze(
  payload: Payload,
  argumenty: { dane: unknown; kluczIdempotencji: string | null; uzytkownik: User | null },
): Promise<OdpowiedzZamowienia> {
  const { kluczIdempotencji: klucz, uzytkownik } = argumenty
  if (!klucz || !WZOR_KLUCZA_IDEMPOTENCJI.test(klucz)) {
    return blad(400, 'Nie udało się wysłać formularza. Odśwież stronę i spróbuj ponownie.')
  }
  const walidacja = schematZamowienia.safeParse(argumenty.dane)
  if (!walidacja.success) return bledyPol(bledyZWalidacji(walidacja.error))
  const dane = walidacja.data

  const koszyk = (await payload.findByID({
    collection: 'carts',
    id: dane.koszyk.id,
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
  })) as Cart | null
  if (!koszyk || !czyKoszykWolajacego(koszyk, dane.koszyk.sekret, uzytkownik)) {
    return blad(404, KOMUNIKAT_KOSZYKA)
  }

  const wczesniejsze = await znajdzPoKluczu(payload, klucz)
  if (wczesniejsze) {
    if (String(idZ(wczesniejsze.koszyk)) !== String(koszyk.id)) {
      return blad(409, 'Ten formularz został już wysłany.')
    }
    return odpowiedzIstniejacego(payload, wczesniejsze)
  }
  if (koszyk.purchasedAt) return blad(409, KOMUNIKAT_ZAMOWIONY)

  // Przerwa z „nie przyjmuj zamówień”: odmowa przed wyceną i płatnością (powtórka z tym samym
  // kluczem już złożonego zamówienia dostała wyżej jego wynik).
  const przerwa = await komunikatPrzerwy(payload)
  if (przerwa) return blad(400, przerwa)

  // Ten sam warunek co lista w formularzu: np. przelew bez danych do wpłaty jest niedostępny.
  const dostawca = await znajdzDostawceDoZamowienia(payload, dane.platnosc.dostawca)
  if (!dostawca) return bledyPol({ 'platnosc.dostawca': 'Wybierz dostępny sposób płatności.' })

  const wycena = await wycen(payload, koszyk, dane)
  if ('tresc' in wycena) return wycena
  if (dane.kwotaPokazana !== undefined && dane.kwotaPokazana !== wycena.razem) {
    const zdanie = zdanieOZmianieKwoty(wycena.razem)
    return {
      status: 409,
      tresc: { rodzaj: 'bledy', komunikat: zdanie, bledy: { [POLE_KWOTY_POKAZANEJ]: zdanie } },
    }
  }

  let zamowienie: Order
  try {
    zamowienie = await utworzZamowienie(payload, {
      dane,
      koszyk,
      wycena,
      dostawca,
      klucz,
      uzytkownik,
    })
  } catch (e) {
    if (czyKonfliktPola(e, 'kluczIdempotencji')) {
      // Równoległe wysłanie z tym samym kluczem: drugie żądanie dostaje wynik pierwszego.
      const istniejace = await znajdzPoKluczu(payload, klucz)
      if (istniejace) return odpowiedzIstniejacego(payload, istniejace)
    }
    throw e
  }

  // Koszyk zajmuje dokładnie jedno zamówienie, nawet przy równoległych żądaniach z różnymi kluczami.
  let zajety: boolean
  try {
    zajety = await zajmijKoszyk(payload, koszyk.id)
  } catch (e) {
    // Bez tego błąd zostawiał zamówienie-sierotę „czeka na płatność”. Koszyka nie zwalniamy —
    // nie wiemy, czy nie zajęło go równoległe zamówienie.
    await wycofajZamowienie(payload, zamowienie, null)
    throw e
  }
  if (!zajety) {
    // Koszyk zajęło inne zamówienie: zostaje zajęty (zwolnienie oddałoby cudzy koszyk).
    await wycofajZamowienie(payload, zamowienie, null)
    return blad(409, KOMUNIKAT_ZAMOWIONY)
  }
  // Użycie kodu zajmowane atomowo: przy wyścigu o ostatnie użycie przegrane zamówienia są wycofane.
  const kodId = wycena.kod?.id
  if (kodId != null && !(await zajmijUzycieKodu(payload, { zamowienieId: zamowienie.id, kodId }))) {
    await wycofajZamowienie(payload, zamowienie, koszyk.id)
    return bledyPol({ kodRabatowy: KOMUNIKATY_KODU.niewazny }, KOMUNIKATY_KODU.niewazny)
  }

  let transakcja: Transaction
  try {
    transakcja = await payload.create({
      collection: 'transactions',
      data: {
        status: 'pending',
        dostawca: dostawca.id as IdDostawcy,
        kluczIdempotencji: klucz,
        order: zamowienie.id,
        cart: koszyk.id,
        customer: zamowienie.customer ?? undefined,
        customerEmail: zamowienie.customerEmail,
        amount: wycena.razem,
        currency: WALUTA,
        items: wycena.pozycje.map((p) => ({
          product: p.produktId,
          variant: p.wariantId ?? undefined,
          quantity: p.ilosc,
          currency: WALUTA,
        })),
      },
      overrideAccess: true,
      depth: 0,
    })
  } catch (e) {
    await wycofajZamowienie(payload, zamowienie, koszyk.id)
    throw e
  }

  let start: WynikRozpoczecia
  try {
    start = await dostawca.rozpocznij(doZaplaty(zamowienie, wycena), { payload })
    if (start.rodzaj === 'formularz') {
      // Żaden dołączony dostawca nie używa formularza osadzonego; witryna go nie obsługuje.
      throw new Error(`Dostawca ${dostawca.id} zwrócił nieobsługiwany rodzaj „formularz”.`)
    }
  } catch (e) {
    payload.logger.error({
      err: e,
      msg: `Dostawca ${dostawca.id}: błąd rozpoczęcia płatności zamówienia ${zamowienie.numer}.`,
    })
    await oznaczNieudanyStart(payload, zamowienie, transakcja, koszyk.id)
    return blad(502, KOMUNIKAT_DOSTAWCY)
  }

  // Od tej chwili płatność może istnieć u dostawcy — zamówienia nie cofamy.
  const idPlatnosci = start.rodzaj === 'instrukcja' ? null : start.idPlatnosci
  let pelne: Order = zamowienie
  try {
    await zapiszZPonowieniem(() =>
      payload.update({
        collection: 'transactions',
        id: transakcja.id,
        data: {
          idPlatnosci,
          adresPlatnosci: start.rodzaj === 'przekierowanie' ? start.adres : null,
        },
        overrideAccess: true,
        depth: 0,
      }),
    )
    pelne = await zapiszZPonowieniem(() =>
      payload.update({
        collection: 'orders',
        id: zamowienie.id,
        data: {
          transactions: [transakcja.id],
          platnosc: { dostawca: dostawca.id as IdDostawcy, idPlatnosci },
        },
        overrideAccess: true,
        depth: 0,
      }),
    )
  } catch (e) {
    // Klient i tak dostaje adres płatności; webhook dopasuje transakcję po id zamówienia.
    payload.logger.error({
      err: e,
      msg: `Zamówienie ${zamowienie.numer}: nie zapisano identyfikatora płatności ${idPlatnosci ?? '-'} (${dostawca.id}). Sprawdź transakcję ręcznie.`,
    })
  }

  const instrukcja = start.rodzaj === 'instrukcja' ? start.tresc : null
  await wyslijPoZlozeniu(payload, pelne, instrukcja)
  await wyslijDoSprzedawcy(payload, pelne, start.rodzaj === 'instrukcja')
  await powiadomDiscordONowymZamowieniu(payload, pelne, start.rodzaj === 'instrukcja')
  // Zalogowany klient dostaje adres w książce adresów (formularz podstawi go następnym razem).
  await zapiszAdresKlienta(payload, uzytkownik, dane.adres)

  const zlozone = skrot(pelne)
  switch (start.rodzaj) {
    case 'instrukcja':
      return {
        status: 201,
        tresc: { rodzaj: 'instrukcja', zamowienie: zlozone, instrukcja: start.tresc },
      }
    case 'przekierowanie':
      return {
        status: 201,
        tresc: { rodzaj: 'przekierowanie', zamowienie: zlozone, adres: start.adres },
      }
  }
}
