// @vitest-environment node
/**
 * Statystyki pulpitu: najlepsze produkty i kolory (30/90 dni), przychód miesiąc do miesiąca
 * (6 miesięcy, czas polski). Tylko zamówienia opłacone. Na końcu jedno zapytanie do bazy testowej.
 */
import { describe, expect, it } from 'vitest'

import { payloadTestowy } from '../../helpers/zamowienia'
import {
  BEZ_KOLORU,
  najlepszeKolory,
  najlepszeProdukty,
  pobierzStatystyki,
  poczatekStatystyk,
  policzStatystyki,
  przychodMiesiecy,
  type ZamowienieDoStatystyk,
} from '@/panel/pulpit/statystyki'

type Pozycja = NonNullable<ZamowienieDoStatystyk['items']>[number]

const pozycja = (
  product: number,
  nazwa: string,
  kolor: string | null,
  ile: number,
  cena: number,
): Pozycja => ({
  product,
  nazwa,
  kolor,
  quantity: ile,
  cenaJednostkowa: cena,
  wartosc: ile * cena,
})

const zamowienie = (
  oplacono: string,
  items: Pozycja[],
  zmiany: Partial<ZamowienieDoStatystyk> = {},
): ZamowienieDoStatystyk => ({
  amount: items.reduce((s, p) => s + (p.wartosc ?? 0), 0) + 1_500,
  status: 'oplacone',
  createdAt: oplacono,
  platnosc: { potwierdzonoO: oplacono },
  items,
  ...zmiany,
})

const TERAZ = new Date('2026-12-14T12:00:00.000Z')
const DNI_30 = new Date('2026-11-14T12:00:00.000Z')
const DNI_90 = new Date('2026-09-15T12:00:00.000Z')

const ZAMOWIENIA: ZamowienieDoStatystyk[] = [
  zamowienie('2026-12-10T10:00:00.000Z', [
    pozycja(1, 'Wazon Spirala', 'Czarny', 2, 11_900),
    pozycja(2, 'Brelok Hex', 'Pomarańczowy', 5, 1_500),
  ]),
  zamowienie('2026-12-01T10:00:00.000Z', [pozycja(2, 'Brelok Hex', 'czarny', 1, 1_500)], {
    status: 'wyslane',
  }),
  // Starsze niż 30 dni, młodsze niż 90.
  zamowienie('2026-10-20T10:00:00.000Z', [pozycja(1, 'Wazon Spirala', 'Biały', 4, 11_900)]),
  // Anulowane i nieopłacone nie wchodzą.
  zamowienie('2026-12-11T10:00:00.000Z', [pozycja(3, 'Doniczka', 'Biały', 50, 5_000)], {
    status: 'anulowane',
  }),
  zamowienie('2026-12-12T10:00:00.000Z', [pozycja(3, 'Doniczka', null, 50, 5_000)], {
    status: 'oczekuje-na-platnosc',
  }),
]

describe('najlepsze produkty i kolory', () => {
  it('30 dni: sztuki i kwoty z opłaconych zamówień, od najlepiej sprzedających się', () => {
    expect(najlepszeProdukty(ZAMOWIENIA, DNI_30)).toEqual([
      { klucz: '2', nazwa: 'Brelok Hex', sztuk: 6, kwotaGrosze: 9_000 },
      { klucz: '1', nazwa: 'Wazon Spirala', sztuk: 2, kwotaGrosze: 23_800 },
    ])
  })

  it('90 dni obejmuje starsze zamówienia', () => {
    const produkty = najlepszeProdukty(ZAMOWIENIA, DNI_90)
    expect(produkty[0]).toMatchObject({ nazwa: 'Wazon Spirala', sztuk: 6, kwotaGrosze: 71_400 })
  })

  it('kolory: bez względu na wielkość liter; brak koloru ma własną pozycję', () => {
    const kolory = najlepszeKolory(ZAMOWIENIA, DNI_30)
    expect(kolory).toEqual([
      { klucz: 'pomarańczowy', nazwa: 'Pomarańczowy', sztuk: 5, kwotaGrosze: 7_500 },
      { klucz: 'czarny', nazwa: 'Czarny', sztuk: 3, kwotaGrosze: 25_300 },
    ])
    const bezKoloru = najlepszeKolory(
      [zamowienie('2026-12-10T10:00:00.000Z', [pozycja(9, 'X', null, 1, 100)])],
      DNI_30,
    )
    expect(bezKoloru[0]?.nazwa).toBe(BEZ_KOLORU)
  })

  it('ogranicza listę do podanej liczby pozycji', () => {
    const wiele = Array.from({ length: 8 }, (_, i) =>
      zamowienie('2026-12-10T10:00:00.000Z', [pozycja(i + 1, `P${i}`, `K${i}`, i + 1, 100)]),
    )
    expect(najlepszeProdukty(wiele, DNI_30)).toHaveLength(5)
    expect(najlepszeProdukty(wiele, DNI_30, 2).map((p) => p.nazwa)).toEqual(['P7', 'P6'])
  })
})

describe('przychód miesiąc do miesiąca', () => {
  it('6 miesięcy od najstarszego, kwoty z dostawą, puste miesiące jako zero', () => {
    const miesiace = przychodMiesiecy(ZAMOWIENIA, TERAZ)
    expect(miesiace.map((m) => m.etykieta)).toEqual([
      'lipiec 2026',
      'sierpień 2026',
      'wrzesień 2026',
      'październik 2026',
      'listopad 2026',
      'grudzień 2026',
    ])
    expect(miesiace[3]).toMatchObject({ kwotaGrosze: 47_600 + 1_500, zamowien: 1 })
    expect(miesiace[4]).toMatchObject({ kwotaGrosze: 0, zamowien: 0 })
    expect(miesiace[5]).toMatchObject({
      kwotaGrosze: 23_800 + 7_500 + 1_500 + 1_500 + 1_500,
      zamowien: 2,
    })
  })

  it('granica miesiąca w czasie polskim: 30 listopada 23:30 UTC to już grudzień', () => {
    const miesiace = przychodMiesiecy(
      [zamowienie('2026-11-30T23:30:00.000Z', [pozycja(1, 'A', null, 1, 1_000)])],
      TERAZ,
    )
    expect(miesiace[5]?.zamowien).toBe(1)
    expect(miesiace[4]?.zamowien).toBe(0)
  })

  it('zapytanie sięga po wcześniejszą z granic: początek lipca (6 miesięcy) przed 90 dniami', () => {
    expect(poczatekStatystyk(TERAZ).toISOString()).toBe('2026-06-30T22:00:00.000Z')
  })

  it('policzStatystyki składa okresy 30 i 90 dni oraz miesiące', () => {
    const wynik = policzStatystyki(ZAMOWIENIA, TERAZ, true)
    expect(wynik.okresy.map((o) => o.dni)).toEqual([30, 90])
    expect(wynik.miesiace).toHaveLength(6)
    expect(wynik.obciete).toBe(true)
  })

  it('pobierzStatystyki czyta bazę jednym zapytaniem bez błędu', async () => {
    const wynik = await pobierzStatystyki(await payloadTestowy())
    expect(wynik.okresy).toHaveLength(2)
    expect(wynik.miesiace).toHaveLength(6)
  })
})
