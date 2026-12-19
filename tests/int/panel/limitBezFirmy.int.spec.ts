// @vitest-environment node
/**
 * Licznik limitu działalności nierejestrowanej: granice kwartału w czasie polskim, suma opłaconych
 * zamówień (z dostawą, bez anulowanych), progi ostrzeżeń i chwila przekroczenia. Na końcu odczyt
 * z bazy testowej: licznik tylko po zaznaczeniu sprzedaży bez firmy, limit niewidoczny publicznie.
 */
import { afterAll, describe, expect, it } from 'vitest'

import { payloadTestowy } from '../../helpers/zamowienia'

import {
  kwartalSklepu,
  miesiacSklepu,
  poczatekMiesiaca,
  przesunMiesiac,
} from '@/panel/pulpit/kalendarz'
import {
  LIMIT_KWARTALNY_2026_GROSZE,
  pobierzStanLimitu,
  policzLimit,
  type ZamowienieDoLimitu,
} from '@/panel/pulpit/limitBezFirmy'

const zamowienie = (
  kwota: number,
  oplacono: string | null,
  zmiany: Partial<ZamowienieDoLimitu> = {},
): ZamowienieDoLimitu => ({
  amount: kwota,
  status: 'oplacone',
  createdAt: oplacono ?? '2026-11-01T10:00:00.000Z',
  platnosc: oplacono ? { potwierdzonoO: oplacono } : {},
  ...zmiany,
})

const TERAZ = new Date('2026-12-14T12:00:00.000Z')

describe('kalendarz sklepu (Europe/Warsaw)', () => {
  it('kwartał IV 2026: od 1 października 00:00 czasu polskiego (UTC+2) do 1 stycznia (UTC+1)', () => {
    const k = kwartalSklepu(TERAZ)
    expect(k).toMatchObject({ rok: 2026, numer: 4 })
    expect(k.od.toISOString()).toBe('2026-09-30T22:00:00.000Z')
    expect(k.do.toISOString()).toBe('2026-12-31T23:00:00.000Z')
  })

  it('sylwester 23:30 czasu polskiego to jeszcze IV kwartał, 00:30 to już I kwartał', () => {
    expect(kwartalSklepu(new Date('2026-12-31T22:30:00.000Z')).numer).toBe(4)
    const nowy = kwartalSklepu(new Date('2026-12-31T23:30:00.000Z'))
    expect(nowy).toMatchObject({ rok: 2027, numer: 1 })
  })

  it('kwartał II: od 1 kwietnia (czas letni, UTC+2)', () => {
    const k = kwartalSklepu(new Date('2026-05-10T12:00:00.000Z'))
    expect(k.numer).toBe(2)
    expect(k.od.toISOString()).toBe('2026-03-31T22:00:00.000Z')
    expect(k.do.toISOString()).toBe('2026-06-30T22:00:00.000Z')
  })

  it('przesuwanie miesięcy przez granicę roku', () => {
    expect(przesunMiesiac({ rok: 2026, miesiac: 1 }, -1)).toEqual({ rok: 2025, miesiac: 12 })
    expect(przesunMiesiac({ rok: 2026, miesiac: 12 }, 1)).toEqual({ rok: 2027, miesiac: 1 })
    expect(przesunMiesiac({ rok: 2026, miesiac: 12 }, -5)).toEqual({ rok: 2026, miesiac: 7 })
    expect(miesiacSklepu(new Date('2026-11-30T23:30:00.000Z'))).toEqual({ rok: 2026, miesiac: 12 })
    expect(poczatekMiesiaca({ rok: 2026, miesiac: 3 }).toISOString()).toBe(
      '2026-02-28T23:00:00.000Z',
    )
  })
})

describe('policzLimit', () => {
  it('limit 2026: 10 813,50 zł (225% z 4806 zł)', () => {
    expect(LIMIT_KWARTALNY_2026_GROSZE).toBe(1_081_350)
    expect(Math.round(480_600 * 2.25)).toBe(LIMIT_KWARTALNY_2026_GROSZE)
  })

  it('sumuje opłacone zamówienia z kwartału razem z dostawą; pomija anulowane, nieopłacone i inne kwartały', () => {
    const stan = policzLimit(
      [
        zamowienie(10_000, '2026-10-05T10:00:00.000Z'),
        zamowienie(20_000, '2026-12-01T10:00:00.000Z', { status: 'wyslane' }),
        zamowienie(5_000, '2026-11-01T10:00:00.000Z', { status: 'w-druku' }),
        zamowienie(99_000, '2026-11-02T10:00:00.000Z', { status: 'anulowane' }),
        zamowienie(99_000, null, { status: 'oczekuje-na-platnosc' }),
        // 30 września 23:30 czasu polskiego — poprzedni kwartał.
        zamowienie(99_000, '2026-09-30T21:30:00.000Z'),
      ],
      LIMIT_KWARTALNY_2026_GROSZE,
      TERAZ,
    )
    expect(stan.przychodGrosze).toBe(35_000)
    expect(stan.zamowien).toBe(3)
    expect(stan.poziom).toBe('w-normie')
    expect(stan.przekroczonoO).toBeNull()
  })

  it('bez potwierdzenia płatności liczy datę złożenia zamówienia', () => {
    const stan = policzLimit(
      [zamowienie(1_000, null, { createdAt: '2026-10-10T10:00:00.000Z' })],
      100_000,
      TERAZ,
    )
    expect(stan.przychodGrosze).toBe(1_000)
  })

  it('od 80% limitu: „blisko”; dokładnie limit to jeszcze nie przekroczenie', () => {
    expect(
      policzLimit([zamowienie(79_999, '2026-11-01T10:00:00.000Z')], 100_000, TERAZ).poziom,
    ).toBe('w-normie')
    expect(
      policzLimit([zamowienie(80_000, '2026-11-01T10:00:00.000Z')], 100_000, TERAZ).poziom,
    ).toBe('blisko')
    const rowno = policzLimit([zamowienie(100_000, '2026-11-01T10:00:00.000Z')], 100_000, TERAZ)
    expect(rowno.poziom).toBe('blisko')
    expect(rowno.przekroczonoO).toBeNull()
  })

  it('przekroczenie: chwila opłacenia zamówienia, którym suma przeszła limit', () => {
    const stan = policzLimit(
      [
        zamowienie(60_000, '2026-12-02T10:00:00.000Z'),
        zamowienie(50_000, '2026-11-01T10:00:00.000Z'),
        zamowienie(10_000, '2026-12-10T10:00:00.000Z'),
      ],
      100_000,
      TERAZ,
    )
    expect(stan.poziom).toBe('przekroczony')
    expect(stan.przychodGrosze).toBe(120_000)
    expect(stan.ulamek).toBeCloseTo(1.2)
    expect(stan.przekroczonoO).toBe('2026-12-02T10:00:00.000Z')
  })

  it('bez wpisanego limitu: sam przychód, poziom „brak-limitu”', () => {
    for (const limit of [null, undefined, 0]) {
      const stan = policzLimit([zamowienie(5_000, '2026-11-01T10:00:00.000Z')], limit, TERAZ)
      expect(stan).toMatchObject({ limitGrosze: null, ulamek: null, poziom: 'brak-limitu' })
      expect(stan.przychodGrosze).toBe(5_000)
    }
  })
})

describe('licznik i statystyki z bazy', () => {
  const ustaw = async (bezFirmy: { wlaczone: boolean; limitKwartalnyGroszy?: number | null }) =>
    (await payloadTestowy()).updateGlobal({
      slug: 'ustawienia-sklepu',
      data: { bezFirmy },
      overrideAccess: true,
    })

  afterAll(() => ustaw({ wlaczone: false }))

  it('bez zaznaczenia „sprzedaję bez firmy” licznika nie ma; po zaznaczeniu jest stan kwartału', async () => {
    const payload = await payloadTestowy()
    await ustaw({ wlaczone: false })
    expect(await pobierzStanLimitu(payload)).toBeNull()

    await ustaw({ wlaczone: true, limitKwartalnyGroszy: LIMIT_KWARTALNY_2026_GROSZE })
    const stan = await pobierzStanLimitu(payload)
    expect(stan).toMatchObject({ limitGrosze: LIMIT_KWARTALNY_2026_GROSZE })
    expect(stan?.przychodGrosze).toBeGreaterThanOrEqual(0)
  })

  it('limit kwartalny w ustawieniach jest tylko dla administratora (global jest publiczny)', async () => {
    const payload = await payloadTestowy()
    await ustaw({ wlaczone: true, limitKwartalnyGroszy: LIMIT_KWARTALNY_2026_GROSZE })
    const publicznie = await payload.findGlobal({
      slug: 'ustawienia-sklepu',
      overrideAccess: false,
    })
    expect(publicznie.bezFirmy).toBeUndefined()
  })
})
