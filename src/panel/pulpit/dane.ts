/**
 * Dane pulpitu „Dziś”: liczniki zamówień, przychód, zamówienia czekające na ruch sprzedawcy
 * i kolejka druku. Czytane na serwerze z uprawnieniami administratora — wołaj tylko z widoku
 * panelu, który sam sprawdził, że użytkownik jest administratorem.
 */
import type { Payload, Where } from 'payload'

import { GODZINY_NA_PLATNOSC_ONLINE } from '@/lib/porzadki'
import {
  DOZWOLONE_PRZEJSCIA,
  czyStatusZamowienia,
  type IdDostawcy,
  type StatusZamowienia,
} from '@/lib/zamowienie/statusy'
import type { Order } from '@/payload-types'
import { kluczKolejki } from './kolejkaNapisow'
import { pobierzPlatnosciDoSprawdzenia, type PlatnoscDoSprawdzenia } from './platnosciDoSprawdzenia'

export {
  WARUNEK_SPRAW_DO_SPRAWDZENIA,
  pobierzPlatnosciDoSprawdzenia,
  type PlatnoscDoSprawdzenia,
} from './platnosciDoSprawdzenia'

const DZIEN_MS = 24 * 60 * 60 * 1000
/** Stany, w których pieniądze są już u sprzedawcy. */
export const STANY_OPLACONE: StatusZamowienia[] = ['oplacone', 'w-druku', 'wyslane']
const MAKS_DO_RUCHU = 8
/** Górna granica zamówień branych do sum i kolejki — pulpit ma być szybki także w dużym sklepie. */
const MAKS_ZAMOWIEN = 2000

export interface Licznik {
  klucz: 'czeka' | 'do-druku' | 'w-druku' | 'wyslane'
  etykieta: string
  opis: string
  liczba: number
  /** Adres listy zamówień z tym samym filtrem. */
  adres: string
}

export interface Przychod {
  dni: 7 | 30
  kwotaGrosze: number
  zamowien: number
}

export interface ZamowienieDoRuchu {
  id: number | string
  numer: string
  klient: string
  kwotaGrosze: number
  status: StatusZamowienia
  zlozono: string
  dostawca: IdDostawcy | null
  dostawa: string | null
  /** Następny zwykły krok (bez anulowania) albo null. */
  nastepny: StatusZamowienia | null
}

export interface PozycjaKolejki {
  klucz: string
  nazwa: string
  kolor: string | null
  rozmiar: string | null
  /** Własny napis: każda pozycja z napisem to osobny wiersz (każdy trzeba wydrukować osobno). */
  napis: string | null
  /** Numer zamówienia — tylko przy pozycji z napisem. */
  numerZamowienia: string | null
  /** Sztuki z zamówień opłaconych, jeszcze nie w druku. */
  doDruku: number
  /** Sztuki z zamówień oznaczonych „w druku”. */
  wDruku: number
}

export interface FilamentKoloru {
  kolor: string
  /** Szacunek: waga produktu × sztuki do druku. */
  gramy: number
  sztuk: number
  /** Sztuki produktów bez podanej wagi (nie weszły do sumy). */
  sztukBezWagi: number
}

export interface DanePulpitu {
  liczniki: Licznik[]
  przychod: Przychod[]
  doRuchu: ZamowienieDoRuchu[]
  doRuchuRazem: number
  /** Zamówienia opłacane online, które czekają na płatność (są w kafelku, nie ma ich na liście). */
  czekaOnline: number
  kolejka: PozycjaKolejki[]
  filament: FilamentKoloru[]
  /** Czy w sklepie było jakiekolwiek zamówienie. */
  saZamowienia: boolean
  /** Zamówienia online czekające na płatność dłużej niż 25 h (webhook mógł nie dojść). */
  czekaOnlineZaDlugo: number
  /** Zamówienia z nierozstrzygniętą sprawą „płatność do sprawdzenia” (`./platnosciDoSprawdzenia.ts`). */
  platnosciDoSprawdzenia: PlatnoscDoSprawdzenia[]
  /** Ile ich jest naprawdę — lista wyżej pokazuje najwyżej kilka najstarszych. */
  platnosciDoSprawdzeniaLacznie: number
  /** Limit zamówień obciął sumy lub kolejkę — pulpit pokazuje tylko część danych. */
  obcietoDane: boolean
}

const LISTA = '/admin/collections/orders'

function adresListy(warunki: Record<string, string>): string {
  const parametry = new URLSearchParams()
  Object.entries(warunki).forEach(([pole, wartosc], i) => {
    const [nazwa, operator] = pole.split('|')
    parametry.set(`where[and][${i}][${nazwa}][${operator ?? 'equals'}]`, wartosc)
  })
  return `${LISTA}?${parametry.toString()}`
}

const idZ = (w: unknown): number | null => {
  if (typeof w === 'number') return w
  if (w && typeof w === 'object' && typeof (w as { id?: unknown }).id === 'number') {
    return (w as { id: number }).id
  }
  return null
}

async function policz(payload: Payload, where: Where): Promise<number> {
  return (await payload.count({ collection: 'orders', where, overrideAccess: true })).totalDocs
}

async function pobierz(
  payload: Payload,
  where: Where,
  limit = MAKS_ZAMOWIEN,
  sort: 'createdAt' | '-createdAt' = 'createdAt',
): Promise<Order[]> {
  const wynik = await payload.find({
    collection: 'orders',
    where,
    sort,
    depth: 0,
    limit,
    overrideAccess: true,
  })
  return wynik.docs
}

/** Następny krok realizacji: pierwszy dozwolony stan inny niż anulowanie. */
export function nastepnyKrok(status: StatusZamowienia): StatusZamowienia | null {
  return DOZWOLONE_PRZEJSCIA[status].find((s) => s !== 'anulowane') ?? null
}

/** „1 zamówienie”, „4 zamówienia”, „5 zamówień” (polska odmiana liczebnika). */
function zamowien(n: number, przymiotnik: [string, string, string]): string {
  const dziesiatki = n % 100
  const jednosci = n % 10
  if (n === 1) return `1 zamówienie ${przymiotnik[0]}`
  if (jednosci >= 2 && jednosci <= 4 && (dziesiatki < 12 || dziesiatki > 14)) {
    return `${n} zamówienia ${przymiotnik[1]}`
  }
  return `${n} zamówień ${przymiotnik[2]}`
}

/**
 * Opis pod listą „Zamówienia do obsłużenia”. Lista ma tylko zamówienia, przy których sprzedawca
 * ma ruch, więc jej liczba jest mniejsza niż suma kafelków „Czeka na płatność” + „Do druku”:
 * zamówienia opłacane online czekają na operatora płatności. Opis to mówi wprost.
 */
export function opisListyDoRuchu(dane: {
  pokazane: number
  razem: number
  czekaOnline: number
}): string | null {
  const zdania: string[] = []
  if (dane.razem > dane.pokazane) {
    zdania.push(
      `Pokazuję ${dane.pokazane} najstarszych z ${dane.razem}, przy których masz coś do zrobienia.`,
    )
  }
  if (dane.czekaOnline > 0) {
    zdania.push(
      `Lista pomija ${zamowien(dane.czekaOnline, ['opłacane', 'opłacane', 'opłacanych'])} online, które czekają na płatność — ich stan zmieni operator płatności.`,
    )
  }
  return zdania.length > 0 ? zdania.join(' ') : null
}

/** Zamówienia opłacone w ostatnich `dni` dniach: suma kwot i liczba. */
export function sumaPrzychodu(zamowienia: readonly Order[], dni: 7 | 30, teraz: Date): Przychod {
  const od = teraz.getTime() - dni * DZIEN_MS
  const wOkresie = zamowienia.filter((z) => {
    const kiedy = new Date(z.platnosc?.potwierdzonoO ?? z.createdAt).getTime()
    return kiedy >= od
  })
  return {
    dni,
    kwotaGrosze: wOkresie.reduce((suma, z) => suma + (z.amount ?? 0), 0),
    zamowien: wOkresie.length,
  }
}

/** Pozycje zamówień do druku i w druku, zgrupowane według produktu, koloru i rozmiaru. */
export function zbudujKolejke(zamowienia: readonly Order[]): PozycjaKolejki[] {
  const grupy = new Map<string, PozycjaKolejki>()
  for (const zamowienie of zamowienia) {
    const wDruku = zamowienie.status === 'w-druku'
    for (const [numer, pozycja] of (zamowienie.items ?? []).entries()) {
      const nazwa = pozycja.nazwa ?? 'Produkt'
      const kolor = pozycja.kolor ?? null
      const rozmiar = pozycja.rozmiar ?? null
      const { klucz, napis, numerZamowienia } = kluczKolejki(zamowienie, pozycja, numer)
      const dotad = grupy.get(klucz) ?? {
        klucz,
        nazwa,
        kolor,
        rozmiar,
        napis,
        numerZamowienia,
        doDruku: 0,
        wDruku: 0,
      }
      grupy.set(klucz, {
        ...dotad,
        doDruku: dotad.doDruku + (wDruku ? 0 : pozycja.quantity),
        wDruku: dotad.wDruku + (wDruku ? pozycja.quantity : 0),
      })
    }
  }
  return [...grupy.values()].sort(
    (a, b) => b.doDruku - a.doDruku || a.nazwa.localeCompare(b.nazwa, 'pl'),
  )
}

/** Szacunek filamentu na kolor dla zamówień opłaconych (jeszcze nie w druku). */
export function szacujFilament(
  zamowienia: readonly Order[],
  wagiProduktow: ReadonlyMap<number, number>,
): FilamentKoloru[] {
  const kolory = new Map<string, FilamentKoloru>()
  for (const zamowienie of zamowienia) {
    if (zamowienie.status !== 'oplacone') continue
    for (const pozycja of zamowienie.items ?? []) {
      const kolor = pozycja.kolor ?? 'Bez wyboru koloru'
      const produktId = idZ(pozycja.product)
      const waga = produktId != null ? wagiProduktow.get(produktId) : undefined
      const dotad = kolory.get(kolor) ?? { kolor, gramy: 0, sztuk: 0, sztukBezWagi: 0 }
      kolory.set(kolor, {
        ...dotad,
        gramy: dotad.gramy + (waga ?? 0) * pozycja.quantity,
        sztuk: dotad.sztuk + pozycja.quantity,
        sztukBezWagi: dotad.sztukBezWagi + (waga == null ? pozycja.quantity : 0),
      })
    }
  }
  return [...kolory.values()].sort((a, b) => b.gramy - a.gramy || b.sztuk - a.sztuk)
}

export async function wagiProduktow(payload: Payload, zamowienia: readonly Order[]) {
  const identyfikatory = [
    ...new Set(
      zamowienia
        .flatMap((z) => z.items ?? [])
        .map((p) => idZ(p.product))
        .filter((id): id is number => id != null),
    ),
  ]
  const wagi = new Map<number, number>()
  if (identyfikatory.length === 0) return wagi
  const produkty = await payload.find({
    collection: 'products',
    where: { id: { in: identyfikatory } },
    depth: 0,
    limit: identyfikatory.length,
    pagination: false,
    overrideAccess: true,
    select: { wagaG: true },
  })
  for (const produkt of produkty.docs) {
    if (typeof produkt.wagaG === 'number' && produkt.wagaG > 0) wagi.set(produkt.id, produkt.wagaG)
  }
  return wagi
}

function doRuchu(zamowienie: Order): ZamowienieDoRuchu | null {
  if (!czyStatusZamowienia(zamowienie.status)) return null
  const adres = zamowienie.shippingAddress
  const klient = [adres?.firstName, adres?.lastName].filter(Boolean).join(' ')
  return {
    id: zamowienie.id,
    numer: zamowienie.numer ?? String(zamowienie.id),
    klient: klient || zamowienie.customerEmail || 'Klient',
    kwotaGrosze: zamowienie.amount ?? 0,
    status: zamowienie.status,
    zlozono: zamowienie.createdAt,
    dostawca: zamowienie.platnosc?.dostawca ?? null,
    dostawa: zamowienie.dostawa?.nazwa ?? null,
    nastepny: nastepnyKrok(zamowienie.status),
  }
}

/** Zamówienia, przy których sprzedawca ma coś do zrobienia; płatności online potwierdza operator. */
const WYMAGAJA_RUCHU: Where = {
  or: [
    { status: { in: ['oplacone', 'w-druku'] } },
    {
      and: [
        { status: { equals: 'oczekuje-na-platnosc' } },
        { 'platnosc.dostawca': { equals: 'przelew' } },
      ],
    },
  ],
}

export async function pobierzDanePulpitu(
  payload: Payload,
  teraz = new Date(),
  /** Górna granica zamówień w sumach i kolejce (testy podają mniejszą). */
  maksZamowien = MAKS_ZAMOWIEN,
): Promise<DanePulpitu> {
  const tydzienTemu = new Date(teraz.getTime() - 7 * DZIEN_MS).toISOString()
  const miesiacTemu = new Date(teraz.getTime() - 30 * DZIEN_MS).toISOString()
  const granicaOnline = new Date(teraz.getTime() - GODZINY_NA_PLATNOSC_ONLINE * 3600_000)

  const wyslaneOstatnio: Where = {
    and: [
      { status: { equals: 'wyslane' } },
      { 'przesylka.wyslanoO': { greater_than_equal: tydzienTemu } },
    ],
  }
  const [
    czeka,
    doDruku,
    wDruku,
    wyslane,
    wszystkie,
    oplacone,
    wRealizacji,
    czekajaceNaRuch,
    ileNaRuch,
    czekaOnline,
    czekaOnlineZaDlugo,
    platnosciDoSprawdzenia,
  ] = await Promise.all([
    policz(payload, { status: { equals: 'oczekuje-na-platnosc' } }),
    policz(payload, { status: { equals: 'oplacone' } }),
    policz(payload, { status: { equals: 'w-druku' } }),
    policz(payload, wyslaneOstatnio),
    policz(payload, {}),
    pobierz(
      payload,
      {
        and: [
          { status: { in: STANY_OPLACONE } },
          {
            or: [
              { 'platnosc.potwierdzonoO': { greater_than_equal: miesiacTemu } },
              {
                and: [
                  { 'platnosc.potwierdzonoO': { exists: false } },
                  { createdAt: { greater_than_equal: miesiacTemu } },
                ],
              },
            ],
          },
        ],
        // Od najnowszych: gdyby miesiąc przekroczył limit, z sumy wypadną najstarsze, nie dzisiejsze.
      },
      maksZamowien,
      '-createdAt',
    ),
    pobierz(payload, { status: { in: ['oplacone', 'w-druku'] } }, maksZamowien),
    pobierz(payload, WYMAGAJA_RUCHU, MAKS_DO_RUCHU),
    policz(payload, WYMAGAJA_RUCHU),
    policz(payload, {
      and: [
        { status: { equals: 'oczekuje-na-platnosc' } },
        { 'platnosc.dostawca': { not_equals: 'przelew' } },
      ],
    }),
    policz(payload, {
      and: [
        { status: { equals: 'oczekuje-na-platnosc' } },
        { 'platnosc.dostawca': { not_equals: 'przelew' } },
        { createdAt: { less_than: granicaOnline.toISOString() } },
      ],
    }),
    pobierzPlatnosciDoSprawdzenia(payload, MAKS_DO_RUCHU),
  ])

  return {
    liczniki: [
      {
        klucz: 'czeka',
        etykieta: 'Czeka na płatność',
        opis: 'Klient jeszcze nie zapłacił',
        liczba: czeka,
        adres: adresListy({ status: 'oczekuje-na-platnosc' }),
      },
      {
        klucz: 'do-druku',
        etykieta: 'Opłacone — do druku',
        opis: 'Możesz zaczynać druk',
        liczba: doDruku,
        adres: adresListy({ status: 'oplacone' }),
      },
      {
        klucz: 'w-druku',
        etykieta: 'W druku',
        opis: 'Do spakowania i wysłania',
        liczba: wDruku,
        adres: adresListy({ status: 'w-druku' }),
      },
      {
        klucz: 'wyslane',
        etykieta: 'Wysłane',
        opis: 'W ostatnich 7 dniach',
        liczba: wyslane,
        adres: adresListy({
          status: 'wyslane',
          'przesylka.wyslanoO|greater_than_equal': tydzienTemu,
        }),
      },
    ],
    przychod: [sumaPrzychodu(oplacone, 7, teraz), sumaPrzychodu(oplacone, 30, teraz)],
    doRuchu: czekajaceNaRuch.map(doRuchu).filter((z): z is ZamowienieDoRuchu => z !== null),
    doRuchuRazem: ileNaRuch,
    czekaOnline,
    kolejka: zbudujKolejke(wRealizacji),
    filament: szacujFilament(wRealizacji, await wagiProduktow(payload, wRealizacji)),
    saZamowienia: wszystkie > 0,
    czekaOnlineZaDlugo,
    platnosciDoSprawdzenia: platnosciDoSprawdzenia.lista,
    platnosciDoSprawdzeniaLacznie: platnosciDoSprawdzenia.lacznie,
    // Pełna paczka = mogło być więcej (bez dodatkowego liczenia; bez przebudowy zapytań).
    obcietoDane: oplacone.length >= maksZamowien || wRealizacji.length >= maksZamowien,
  }
}
