/**
 * Porządki w bazie bez crona (A-02, A-11). `uruchomPorzadkiOkazjonalnie` wywołują: utworzenie koszyka
 * (`src/collections/KoszykiLimity.ts`), złożenie zamówienia (`src/lib/zamowienie/endpoint.ts`) oraz
 * zegar co godzinę (`zaplanujPorzadkiOkresowe` z `src/instrumentation-node.ts`) — także bez ruchu.
 * Działa najwyżej raz na `ODSTEP_PORZADKOW_MS` w procesie, w tle (nie opóźnia odpowiedzi), a błąd
 * trafia tylko do logu.
 *
 * 1. Porzucone koszyki gości: bez klienta, niezamówione, nieruszane od `DNI_PORZUCONEGO_KOSZYKA` dni
 *    i niepowiązane z żadnym zamówieniem ani transakcją — usuwane (paczkami po 200, do wyczerpania
 *    kandydatów, najwyżej 50 paczek na przebieg). Tak samo stare koszyki zalogowanych klientów
 *    (`DNI_PORZUCONEGO_KOSZYKA_KLIENTA`), z wyjątkiem najnowszego koszyka każdego klienta.
 * 2. Nieopłacone zamówienia przelewem starsze niż `PRZELEW_DNI_NA_WPLATE` dni (zmienna w `.env`,
 *    domyślnie 7): status „anulowane” (warunkowo, jak przy webhooku), znacznik
 *    `anulowanoAutomatycznieO`, wpis historii („sklep”), transakcja „expired”, koszyk zwolniony,
 *    e-mail do klienta. Gdy przelew dojdzie później,
 *    administrator może przywrócić zamówienie do „Opłacone” (dozwolone dzięki znacznikowi).
 * 3. Zamówienia online bez potwierdzenia starsze niż `GODZINY_NA_PLATNOSC_ONLINE` godzin
 *    (`sprawdzNieoplaconeOnline`): anulowane tylko, gdy dostawca potwierdzi wygaśnięcie płatności;
 *    w pozostałych przypadkach sprawa „płatność do sprawdzenia” dla sprzedawcy. Nigdy nie opłaca.
 * 4. Stare zapytania o druk z pliku razem z plikami i pliki bez zapytania (`src/lib/drukZPliku/porzadki.ts`).
 */
import type { Payload, Where } from 'payload'

import type { Cart, Order } from '@/payload-types'

import {
  KONTEKST_WPIS_HISTORII,
  KONTEKST_ZMIANA_SYSTEMOWA,
} from '@/collections/Zamowienia/historia'
import { oznaczDoWyjasnienia } from '@/platnosci/doWyjasnienia'
import { usunOsieroconePliki, usunStareZapytaniaODruk } from '@/lib/drukZPliku/porzadki'
import { warunkowaZmianaStatusu } from '@/platnosci/przejscieStanu'
import { zamknijOtwartePlatnosci } from '@/platnosci/zamykaniePlatnosci'
import { znajdzDostawce } from '@/platnosci/rejestr'
import type { StanPlatnosciUDostawcy } from '@/platnosci/typy'
import { wyslijPoAnulowaniu } from '@/lib/zamowienie/poczta'
import { zwolnijKoszyk } from '@/lib/zamowienie/zajecieKoszyka'
import { zwolnijUzycieKodu } from '@/lib/kody/uzycie'
import { dniNaWplate } from '@/lib/zamowienie/terminWplaty'

// Termin wpłaty mieszka w `terminWplaty` (czyta go też poczta zamówień — bez cyklu importów).
export { DOMYSLNE_DNI_NA_WPLATE, dniNaWplate } from '@/lib/zamowienie/terminWplaty'

const GODZINA_MS = 60 * 60 * 1000
const DZIEN_MS = 24 * GODZINA_MS
/**
 * Po tylu godzinach zamówienie online bez potwierdzenia jest podejrzane: sesje płatności dostawców
 * wygasają najpóźniej po dobie (Stripe Checkout: 24 h), więc webhook już powinien był dojść.
 */
export const GODZINY_NA_PLATNOSC_ONLINE = 25
export const DNI_PORZUCONEGO_KOSZYKA = 30
/** Klient wraca rzadziej niż gość, ale najnowszy koszyk i tak zostaje — starsze to śmieci. */
export const DNI_PORZUCONEGO_KOSZYKA_KLIENTA = 30
export const ODSTEP_PORZADKOW_MS = 60 * 60 * 1000
const PACZKA = 200
/** Najwyżej 50 paczek koszyków (10 000 kandydatów) na przebieg porządków. */
const MAKS_OBROTOW = 50

const idZ = (w: unknown): number | string | null => {
  if (typeof w === 'number' || typeof w === 'string') return w
  if (w && typeof w === 'object' && 'id' in w) return (w as { id: number | string }).id
  return null
}

/** Rozmiar paczki i górna granica liczby paczek na jeden przebieg (do testów — mniejsze). */
export interface OpcjePorzadkowKoszykow {
  paczka?: number
  maksObrotow?: number
}

/** Warunki porzuconego koszyka gościa albo klienta; te same przy wyborze i przy samym usunięciu. */
const warunkiPorzuconego = (klient: boolean, granica: string): Where => ({
  and: [
    { customer: { exists: klient } },
    { purchasedAt: { exists: false } },
    { updatedAt: { less_than: granica } },
  ],
})

type Kandydat = Pick<Cart, 'id' | 'customer'>

/**
 * Przechodzi wszystkich kandydatów paczkami po rosnącym id (kursor `id > ostatnie`), aż do końca.
 * Wcześniej była jedna paczka bez sortowania: gdy pierwsze 200 kandydatów było chronionych
 * (najnowszy koszyk klienta, koszyk z zamówieniem), zbędne koszyki dalej nie znikały nigdy i bez
 * żadnego śladu. Górna granica obrotów chroni przed długim przebiegiem; jej osiągnięcie trafia do
 * logu, a reszta zostaje na następny przebieg.
 */
async function przejdzKandydatow(
  payload: Payload,
  warunki: Where,
  opis: string,
  usunZPaczki: (paczka: Kandydat[]) => Promise<number>,
  { paczka = PACZKA, maksObrotow = MAKS_OBROTOW }: OpcjePorzadkowKoszykow,
): Promise<number> {
  let usuniete = 0
  let ostatnieId: Cart['id'] | null = null
  for (let obrot = 0; obrot < maksObrotow; obrot++) {
    const zakres: Where =
      ostatnieId === null ? warunki : { and: [warunki, { id: { greater_than: ostatnieId } }] }
    const strona = await payload.find({
      collection: 'carts',
      where: zakres,
      sort: 'id',
      limit: paczka,
      depth: 0,
      overrideAccess: true,
      select: { customer: true },
    })
    const kandydaci: Kandydat[] = strona.docs
    const ostatni = kandydaci.at(-1)
    if (!ostatni) return usuniete
    usuniete += await usunZPaczki(kandydaci)
    if (kandydaci.length < paczka) return usuniete
    ostatnieId = ostatni.id
  }
  payload.logger.warn({
    msg: `Porządki: ${opis} — osiągnięto limit ${maksObrotow} paczek po ${paczka}; reszta koszyków w następnym przebiegu.`,
  })
  return usuniete
}

export async function usunPorzuconeKoszyki(
  payload: Payload,
  teraz = Date.now(),
  opcje: OpcjePorzadkowKoszykow = {},
): Promise<number> {
  const granica = new Date(teraz - DNI_PORZUCONEGO_KOSZYKA * DZIEN_MS).toISOString()
  const warunki = warunkiPorzuconego(false, granica)
  return przejdzKandydatow(
    payload,
    warunki,
    'porzucone koszyki gości',
    (kandydaci) =>
      usunNieuzyteKoszyki(
        payload,
        kandydaci.map((k) => k.id),
        warunki,
      ),
    opcje,
  )
}

/**
 * Stare niezamówione koszyki zalogowanych klientów (puste albo porzucone z pozycjami). Najnowszy
 * koszyk klienta zostaje zawsze — wtyczka sklepu wczytuje go po zalogowaniu (`user.cart.docs[0]`).
 */
export async function usunPorzuconeKoszykiKlientow(
  payload: Payload,
  teraz = Date.now(),
  opcje: OpcjePorzadkowKoszykow = {},
): Promise<number> {
  const granica = new Date(teraz - DNI_PORZUCONEGO_KOSZYKA_KLIENTA * DZIEN_MS).toISOString()
  const warunki = warunkiPorzuconego(true, granica)
  return przejdzKandydatow(
    payload,
    warunki,
    'stare koszyki klientów',
    async (kandydaci) => {
      const najnowsze = await najnowszeKoszykiKlientow(
        payload,
        kandydaci.map((k) => idZ(k.customer)).filter((id) => id != null),
      )
      const ids = kandydaci.map((k) => k.id).filter((id) => !najnowsze.has(String(id)))
      return usunNieuzyteKoszyki(payload, ids, warunki)
    },
    opcje,
  )
}

/** Id (jako tekst) najnowszego koszyka każdego z klientów — wszystkie koszyki, także zamówione. */
async function najnowszeKoszykiKlientow(
  payload: Payload,
  klienci: (number | string)[],
): Promise<Set<string>> {
  const koszyki = await payload.find({
    collection: 'carts',
    where: { customer: { in: [...new Set(klienci)] } },
    sort: ['-createdAt', '-id'],
    pagination: false,
    depth: 0,
    overrideAccess: true,
    select: { customer: true },
  })
  const najnowszy = new Map<string, string>()
  for (const koszyk of koszyki.docs) {
    const klient = String(idZ(koszyk.customer))
    if (!najnowszy.has(klient)) najnowszy.set(klient, String(koszyk.id))
  }
  return new Set(najnowszy.values())
}

/**
 * Usuwa koszyki z listy, które nie są powiązane z żadnym zamówieniem ani transakcją. Usunięcie
 * powtarza `warunki` wyboru (niezamówiony, nieruszany od terminu): koszyk zamówiony albo zmieniony
 * między wyborem a usunięciem zostaje.
 */
async function usunNieuzyteKoszyki(
  payload: Payload,
  ids: Cart['id'][],
  warunki: Where,
): Promise<number> {
  if (ids.length === 0) return 0
  const [zamowienia, transakcje] = await Promise.all([
    payload.find({
      collection: 'orders',
      where: { koszyk: { in: ids } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
      select: { koszyk: true },
    }),
    payload.find({
      collection: 'transactions',
      where: { cart: { in: ids } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
      select: { cart: true },
    }),
  ])
  const uzyte = new Set(
    [...zamowienia.docs.map((z) => idZ(z.koszyk)), ...transakcje.docs.map((t) => idZ(t.cart))].map(
      String,
    ),
  )
  const doUsuniecia = ids.filter((id) => !uzyte.has(String(id)))
  if (doUsuniecia.length === 0) return 0
  const wynik = await payload.delete({
    collection: 'carts',
    where: { and: [{ id: { in: doUsuniecia } }, warunki] },
    overrideAccess: true,
    depth: 0,
  })
  return wynik.docs.length
}

export async function anulujNieoplaconePrzelewy(
  payload: Payload,
  teraz = Date.now(),
): Promise<number> {
  const granica = new Date(teraz - dniNaWplate() * DZIEN_MS).toISOString()
  const stare = await payload.find({
    collection: 'orders',
    where: {
      and: [
        { status: { equals: 'oczekuje-na-platnosc' } },
        { 'platnosc.dostawca': { equals: 'przelew' } },
        { createdAt: { less_than: granica } },
      ],
    },
    limit: PACZKA,
    depth: 0,
    overrideAccess: true,
    select: { koszyk: true, numer: true, customerEmail: true },
  })
  let anulowane = 0
  for (const zamowienie of stare.docs) {
    const krok = krokPorzadkow(payload, zamowienie.id)
    const przeszlo = await krok('zmiana stanu na anulowane', () =>
      warunkowaZmianaStatusu(payload, zamowienie.id, 'oczekuje-na-platnosc', 'anulowane'),
    )
    if (!przeszlo) continue
    anulowane++
    await skutkiAutomatycznegoAnulowania(payload, zamowienie as Order, teraz)
    payload.logger.info({
      msg: `Zamówienie ${zamowienie.numer ?? zamowienie.id}: brak wpłaty przez ${dniNaWplate()} dni — anulowane automatycznie.`,
    })
  }
  return anulowane
}

/**
 * Wykonuje jeden krok porządków dla zamówienia; błąd trafia do logu (tylko id, bez danych klienta)
 * i daje `null`. Stan jest już „anulowane”, więc następny przebieg tego zamówienia nie dokończy —
 * dlatego każdy skutek próbujemy niezależnie od pozostałych, a pętla idzie dalej.
 */
function krokPorzadkow(payload: Payload, id: Order['id']) {
  return async <T>(opis: string, dzialanie: () => Promise<T>): Promise<T | null> => {
    try {
      return await dzialanie()
    } catch (blad) {
      payload.logger.error({
        err: blad,
        msg: `Porządki, zamówienie ${String(id)}: nie udało się — ${opis}.`,
      })
      return null
    }
  }
}

/** `zamowienie` — co najmniej id, numer, koszyk i e-mail klienta (do wiadomości). */
async function skutkiAutomatycznegoAnulowania(
  payload: Payload,
  zamowienie: Order,
  teraz: number,
): Promise<void> {
  const krok = krokPorzadkow(payload, zamowienie.id)
  const zapisane = await krok('znacznik i wpis historii', () =>
    payload.update({
      collection: 'orders',
      id: zamowienie.id,
      data: { anulowanoAutomatycznieO: new Date(teraz).toISOString() },
      overrideAccess: true,
      depth: 0,
      context: {
        [KONTEKST_ZMIANA_SYSTEMOWA]: true,
        [KONTEKST_WPIS_HISTORII]: {
          z: 'oczekuje-na-platnosc',
          na: 'anulowane',
          kto: 'sklep',
          zrodlo: 'system',
        },
      },
    }),
  )
  // Przelew nie ma sesji; online tu trafia tylko po wygaśnięciu u dostawcy — wtedy to nic nie zmienia.
  await zamknijOtwartePlatnosci(payload, zamowienie.id)
  await krok('transakcje „expired”', () =>
    payload.update({
      collection: 'transactions',
      where: { and: [{ order: { equals: zamowienie.id } }, { status: { equals: 'pending' } }] },
      data: { status: 'expired' },
      overrideAccess: true,
      depth: 0,
    }),
  )
  const koszyk = idZ(zamowienie.koszyk)
  if (koszyk != null) await krok('zwolnienie koszyka', () => zwolnijKoszyk(payload, koszyk))
  await krok('zwolnienie użycia kodu', () => zwolnijUzycieKodu(payload, zamowienie.id))
  await krok('e-mail do klienta', () => wyslijPoAnulowaniu(payload, zapisane ?? zamowienie, false))
}

/** Jeden krok `wykonajPorzadki`: błąd trafia do logu i daje 0, kolejne kroki idą dalej. */
async function krokOgolny(
  payload: Payload,
  opis: string,
  dzialanie: () => Promise<number>,
): Promise<number> {
  try {
    return await dzialanie()
  } catch (blad) {
    payload.logger.error({ err: blad, msg: `Porządki: nie udało się — ${opis}.` })
    return 0
  }
}

/** Stan płatności u dostawcy albo `null`, gdy nie da się go bezpiecznie sprawdzić. */
async function stanUDostawcy(
  payload: Payload,
  zamowienie: Pick<Order, 'id' | 'platnosc'>,
): Promise<StanPlatnosciUDostawcy | null> {
  const dostawca = znajdzDostawce(zamowienie.platnosc?.dostawca ?? '')
  const idPlatnosci = zamowienie.platnosc?.idPlatnosci
  if (!dostawca?.sprawdzPlatnosc || !idPlatnosci) return null
  try {
    return await dostawca.sprawdzPlatnosc(idPlatnosci)
  } catch (blad) {
    payload.logger.warn({
      err: blad,
      msg: `Porządki, zamówienie ${String(zamowienie.id)}: nie udało się sprawdzić płatności u dostawcy.`,
    })
    return null
  }
}

/**
 * Zamówienia online „czeka na płatność” starsze niż `GODZINY_NA_PLATNOSC_ONLINE` (webhook
 * „wygasła” mógł nie dojść, a koszyk klienta jest zajęty). Dla każdego:
 * - dostawca potwierdza, że płatność wygasła → anulowanie tą samą drogą co nieopłacony przelew
 *   (warunkowa zmiana stanu, znacznik, historia, transakcja „expired”, koszyk wolny, e-mail);
 * - dostawca pokazuje płatność jako opłaconą → NIE opłacamy (to robi tylko webhook albo sprzedawca),
 *   tylko sprawa „płatność do sprawdzenia”;
 * - stanu nie da się sprawdzić (dostawca bez tej możliwości, błąd sieci) albo sesja wciąż otwarta →
 *   nic nie anulujemy, tylko sprawa; sprzedawca widzi ją na pulpicie.
 * Zwraca liczbę anulowanych.
 */
export async function sprawdzNieoplaconeOnline(
  payload: Payload,
  teraz = Date.now(),
): Promise<number> {
  const granica = new Date(teraz - GODZINY_NA_PLATNOSC_ONLINE * GODZINA_MS).toISOString()
  const stare = await payload.find({
    collection: 'orders',
    where: {
      and: [
        { status: { equals: 'oczekuje-na-platnosc' } },
        { 'platnosc.dostawca': { not_equals: 'przelew' } },
        { createdAt: { less_than: granica } },
      ],
    },
    sort: 'createdAt',
    limit: PACZKA,
    depth: 0,
    overrideAccess: true,
    select: { koszyk: true, numer: true, customerEmail: true, platnosc: true },
  })
  let anulowane = 0
  for (const zamowienie of stare.docs) {
    const krok = krokPorzadkow(payload, zamowienie.id)
    const stan = await stanUDostawcy(payload, zamowienie)
    if (stan === 'wygasla') {
      const przeszlo = await krok('zmiana stanu na anulowane', () =>
        warunkowaZmianaStatusu(payload, zamowienie.id, 'oczekuje-na-platnosc', 'anulowane'),
      )
      if (!przeszlo) continue
      anulowane++
      await skutkiAutomatycznegoAnulowania(payload, zamowienie as Order, teraz)
      continue
    }
    await krok('sprawa „płatność do sprawdzenia”', () =>
      oznaczDoWyjasnienia(payload, zamowienie.id, {
        powod: stan === 'oplacona' ? 'oplacona-u-dostawcy' : 'brak-potwierdzenia',
        dostawca: zamowienie.platnosc?.dostawca ?? '',
        idPlatnosci: zamowienie.platnosc?.idPlatnosci ?? null,
      }),
    )
  }
  return anulowane
}

export async function wykonajPorzadki(
  payload: Payload,
  teraz = Date.now(),
): Promise<{
  koszyki: number
  koszykiKlientow: number
  przelewy: number
  online: number
  zapytaniaODruk: number
  osieroconePliki: number
}> {
  const koszyki = await krokOgolny(payload, 'porzucone koszyki gości', () =>
    usunPorzuconeKoszyki(payload, teraz),
  )
  const koszykiKlientow = await krokOgolny(payload, 'stare koszyki klientów', () =>
    usunPorzuconeKoszykiKlientow(payload, teraz),
  )
  const przelewy = await krokOgolny(payload, 'nieopłacone przelewy', () =>
    anulujNieoplaconePrzelewy(payload, teraz),
  )
  const online = await krokOgolny(payload, 'zamówienia online bez potwierdzenia', () =>
    sprawdzNieoplaconeOnline(payload, teraz),
  )
  const zapytaniaODruk = await krokOgolny(payload, 'stare zapytania o druk z pliku', () =>
    usunStareZapytaniaODruk(payload, teraz),
  )
  const osieroconePliki = await krokOgolny(payload, 'pliki modeli bez zapytania', () =>
    usunOsieroconePliki(payload, teraz),
  )
  return { koszyki, koszykiKlientow, przelewy, online, zapytaniaODruk, osieroconePliki }
}

/**
 * Porządki co `ODSTEP_PORZADKOW_MS` także bez ruchu w sklepie (wołane z `src/instrumentation-node.ts`).
 * Zegar nie trzyma procesu przy życiu (`unref`), a błąd — także pobrania Payload — trafia do logu
 * i nie zatrzymuje kolejnych przebiegów. `uruchomPorzadkiOkazjonalnie` pilnuje, żeby przebieg
 * okresowy i wywołany ruchem nie dublowały się.
 */
export function zaplanujPorzadkiOkresowe(
  pobierzPayload: () => Promise<Payload>,
  odstepMs = ODSTEP_PORZADKOW_MS,
): NodeJS.Timeout {
  const zegar = setInterval(() => {
    void pobierzPayload()
      .then((payload) => uruchomPorzadkiOkazjonalnie(payload))
      .catch((e: unknown) => {
        console.error('Porządki okresowe: nie udało się uruchomić.', e)
      })
  }, odstepMs)
  zegar.unref()
  return zegar
}

let ostatniePorzadki = 0

/** Uruchamia porządki w tle, najwyżej raz na godzinę w tym procesie. */
export function uruchomPorzadkiOkazjonalnie(payload: Payload, teraz = Date.now()): void {
  if (teraz - ostatniePorzadki < ODSTEP_PORZADKOW_MS) return
  ostatniePorzadki = teraz
  void wykonajPorzadki(payload, teraz).catch((e: unknown) => {
    payload.logger.error({ err: e, msg: 'Porządki w bazie (koszyki, przelewy) nie powiodły się.' })
  })
}
