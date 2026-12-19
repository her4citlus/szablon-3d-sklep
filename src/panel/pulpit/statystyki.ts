/**
 * Proste statystyki sprzedaży na pulpicie: najlepiej sprzedające się produkty i kolory filamentu
 * (ostatnie 30 i 90 dni) oraz przychód miesiąc do miesiąca (ostatnie 6 miesięcy, czas polski).
 * Tylko zamówienia opłacone (opłacone, w druku, wysłane), według dnia opłacenia.
 * Jedno zapytanie z ograniczoną liczbą zamówień; pozycje są zapisane w zamówieniu, więc bez N+1.
 */
import type { Payload } from 'payload'

import type { Order } from '@/payload-types'

import { STANY_OPLACONE } from './dane'
import {
  miesiacSklepu,
  nazwaMiesiaca,
  poczatekMiesiaca,
  przesunMiesiac,
  type MiesiacSklepu,
} from './kalendarz'
import { chwilaOplacenia } from './limitBezFirmy'

const DZIEN_MS = 24 * 60 * 60 * 1000
export const OKRESY_STATYSTYK = [30, 90] as const
export const MIESIECY_STATYSTYK = 6
/** Ile pozycji pokazać na liście „najlepsze”. */
export const NAJLEPSZYCH = 5
/** Górna granica zamówień w statystykach — pulpit ma być szybki także w dużym sklepie. */
const MAKS_ZAMOWIEN = 5000
export const BEZ_KOLORU = 'Bez wyboru koloru'

export type ZamowienieDoStatystyk = Pick<
  Order,
  'amount' | 'createdAt' | 'items' | 'platnosc' | 'status'
>
type Pozycja = NonNullable<Order['items']>[number]

export interface SprzedazPozycji {
  klucz: string
  nazwa: string
  sztuk: number
  kwotaGrosze: number
}

export interface PrzychodMiesiaca extends MiesiacSklepu {
  etykieta: string
  kwotaGrosze: number
  zamowien: number
}

export interface StatystykiOkresu {
  dni: (typeof OKRESY_STATYSTYK)[number]
  produkty: SprzedazPozycji[]
  kolory: SprzedazPozycji[]
}

export interface Statystyki {
  okresy: StatystykiOkresu[]
  miesiace: PrzychodMiesiaca[]
  /** Zamówień było więcej niż górna granica — najstarsze nie weszły do sum. */
  obciete: boolean
}

const oplacone = (z: ZamowienieDoStatystyk): boolean =>
  (STANY_OPLACONE as readonly string[]).includes(z.status)

const idProduktu = (p: Pozycja): number | null => {
  const produkt = p.product
  if (typeof produkt === 'number') return produkt
  return produkt && typeof produkt === 'object' ? produkt.id : null
}

const wartoscPozycji = (p: Pozycja): number =>
  p.wartosc ?? (p.cenaJednostkowa ?? 0) * (p.quantity ?? 0)

/** Sumuje sztuki i kwoty pozycji według klucza; zwraca od najlepiej sprzedających się. */
function zsumuj(
  zamowienia: readonly ZamowienieDoStatystyk[],
  od: Date,
  klucz: (p: Pozycja) => { klucz: string; nazwa: string },
  ile: number,
): SprzedazPozycji[] {
  const grupy = new Map<string, SprzedazPozycji>()
  for (const z of zamowienia) {
    if (!oplacone(z) || chwilaOplacenia(z).getTime() < od.getTime()) continue
    for (const p of z.items ?? []) {
      const k = klucz(p)
      const dotad = grupy.get(k.klucz) ?? { ...k, sztuk: 0, kwotaGrosze: 0 }
      grupy.set(k.klucz, {
        ...dotad,
        sztuk: dotad.sztuk + (p.quantity ?? 0),
        kwotaGrosze: dotad.kwotaGrosze + wartoscPozycji(p),
      })
    }
  }
  return [...grupy.values()]
    .sort(
      (a, b) =>
        b.sztuk - a.sztuk || b.kwotaGrosze - a.kwotaGrosze || a.nazwa.localeCompare(b.nazwa, 'pl'),
    )
    .slice(0, ile)
}

/** Najlepiej sprzedające się produkty od chwili `od` (sztuki, potem kwota). */
export function najlepszeProdukty(
  zamowienia: readonly ZamowienieDoStatystyk[],
  od: Date,
  ile = NAJLEPSZYCH,
): SprzedazPozycji[] {
  return zsumuj(
    zamowienia,
    od,
    (p) => {
      const nazwa = p.nazwa ?? 'Produkt'
      return { klucz: String(idProduktu(p) ?? `nazwa:${nazwa}`), nazwa }
    },
    ile,
  )
}

/** Najlepiej sprzedające się kolory filamentu od chwili `od`. */
export function najlepszeKolory(
  zamowienia: readonly ZamowienieDoStatystyk[],
  od: Date,
  ile = NAJLEPSZYCH,
): SprzedazPozycji[] {
  return zsumuj(
    zamowienia,
    od,
    (p) => {
      const kolor = p.kolor?.trim() || BEZ_KOLORU
      return { klucz: kolor.toLocaleLowerCase('pl'), nazwa: kolor }
    },
    ile,
  )
}

/** Przychód z opłaconych zamówień (z dostawą) w ostatnich `ile` miesiącach, od najstarszego. */
export function przychodMiesiecy(
  zamowienia: readonly ZamowienieDoStatystyk[],
  teraz: Date,
  ile = MIESIECY_STATYSTYK,
): PrzychodMiesiaca[] {
  const biezacy = miesiacSklepu(teraz)
  const miesiace = Array.from({ length: ile }, (_, i) => przesunMiesiac(biezacy, i - (ile - 1)))
  const indeks = (m: MiesiacSklepu): number => m.rok * 12 + m.miesiac
  const sumy = new Map(miesiace.map((m) => [indeks(m), { kwotaGrosze: 0, zamowien: 0 }]))
  for (const z of zamowienia) {
    if (!oplacone(z)) continue
    const klucz = indeks(miesiacSklepu(chwilaOplacenia(z)))
    const suma = sumy.get(klucz)
    if (!suma) continue
    sumy.set(klucz, {
      kwotaGrosze: suma.kwotaGrosze + (z.amount ?? 0),
      zamowien: suma.zamowien + 1,
    })
  }
  return miesiace.map((m) => ({
    ...m,
    etykieta: nazwaMiesiaca(m),
    ...(sumy.get(indeks(m)) ?? { kwotaGrosze: 0, zamowien: 0 }),
  }))
}

/** Od kiedy czytać zamówienia: wcześniejsza z granic — 90 dni temu albo początek 6. miesiąca wstecz. */
export function poczatekStatystyk(teraz: Date): Date {
  const odMiesiecy = poczatekMiesiaca(
    przesunMiesiac(miesiacSklepu(teraz), -(MIESIECY_STATYSTYK - 1)),
  )
  const odDni = new Date(teraz.getTime() - Math.max(...OKRESY_STATYSTYK) * DZIEN_MS)
  return odMiesiecy.getTime() < odDni.getTime() ? odMiesiecy : odDni
}

/** Wszystkie statystyki z gotowej listy zamówień. Czysta funkcja. */
export function policzStatystyki(
  zamowienia: readonly ZamowienieDoStatystyk[],
  teraz: Date,
  obciete = false,
): Statystyki {
  return {
    okresy: OKRESY_STATYSTYK.map((dni) => {
      const od = new Date(teraz.getTime() - dni * DZIEN_MS)
      return {
        dni,
        produkty: najlepszeProdukty(zamowienia, od),
        kolory: najlepszeKolory(zamowienia, od),
      }
    }),
    miesiace: przychodMiesiecy(zamowienia, teraz),
    obciete,
  }
}

/** Statystyki dla pulpitu. Czyta z pominięciem kontroli dostępu — tylko z widoku administratora. */
export async function pobierzStatystyki(payload: Payload, teraz = new Date()): Promise<Statystyki> {
  const od = poczatekStatystyk(teraz).toISOString()
  const wynik = await payload.find({
    collection: 'orders',
    where: {
      and: [
        { status: { in: STANY_OPLACONE } },
        {
          or: [
            { 'platnosc.potwierdzonoO': { greater_than_equal: od } },
            {
              and: [
                { 'platnosc.potwierdzonoO': { exists: false } },
                { createdAt: { greater_than_equal: od } },
              ],
            },
          ],
        },
      ],
    },
    // Od najnowszych: gdyby zamówień było za dużo, z sum wypadną najstarsze.
    sort: '-createdAt',
    depth: 0,
    limit: MAKS_ZAMOWIEN,
    overrideAccess: true,
    select: { amount: true, createdAt: true, items: true, platnosc: true, status: true },
  })
  return policzStatystyki(wynik.docs as ZamowienieDoStatystyk[], teraz, wynik.hasNextPage)
}
