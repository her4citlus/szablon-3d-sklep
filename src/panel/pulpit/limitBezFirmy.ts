/**
 * Licznik limitu działalności nierejestrowanej (sprzedaż bez firmy).
 *
 * Zasady według biznes.gov.pl (https://www.biznes.gov.pl/pl/portal/00115, stan na XII 2026):
 * - od 2026 r. limit jest kwartalny: 225% minimalnego wynagrodzenia, w 2026 r. 10 813,50 zł
 *   (płaca minimalna 4806 zł) — kwota zmienia się co roku razem z płacą minimalną;
 * - do limitu wlicza się przychód należny, także niezapłacony; nie wlicza się zwrotów towarów,
 *   bonifikat i skont;
 * - od dnia przekroczenia limitu jest 7 dni na rejestrację działalności w CEIDG.
 *
 * Co liczy sklep: zamówienia opłacone (opłacone, w druku, wysłane) według dnia potwierdzenia
 * płatności, całą kwotę zapłaconą przez klienta, razem z dostawą (źródło nie wyłącza dostawy, więc
 * liczymy ostrożnie). Anulowane nie wchodzą. Nieopłacone zamówienie w sklepie to jeszcze nie
 * sprzedaż (sklep anuluje je, gdy klient nie zapłaci). Sprzedaży poza sklepem i zwrotów sklep nie
 * zna — sprzedawca dolicza je i odejmuje sam.
 */
import type { Payload } from 'payload'

import type { Order } from '@/payload-types'

import { STANY_OPLACONE } from './dane'
import { kwartalSklepu, type KwartalSklepu } from './kalendarz'

/** Limit kwartalny w 2026 r. w groszach (225% z 4806 zł), potwierdzony w biznes.gov.pl. */
export const LIMIT_KWARTALNY_2026_GROSZE = 1_081_350
/** Od tylu procent limitu pulpit ostrzega. */
export const PROG_OSTRZEZENIA = 0.8
export const ZRODLO_LIMITU = 'https://www.biznes.gov.pl/pl/portal/00115'
/** Górna granica zamówień jednego kwartału branych do sumy (sklep bez firmy ma ich mało). */
const MAKS_ZAMOWIEN_KWARTALU = 5000

export type ZamowienieDoLimitu = Pick<Order, 'amount' | 'createdAt' | 'platnosc' | 'status'>

export type PoziomLimitu = 'brak-limitu' | 'w-normie' | 'blisko' | 'przekroczony'

export interface StanLimitu {
  kwartal: KwartalSklepu
  przychodGrosze: number
  limitGrosze: number | null
  zamowien: number
  /** Część limitu (0,5 = połowa); `null`, gdy limitu nie wpisano. */
  ulamek: number | null
  poziom: PoziomLimitu
  /** Chwila opłacenia zamówienia, którym suma przekroczyła limit. */
  przekroczonoO: string | null
}

/** Kiedy pieniądze wpłynęły: potwierdzenie płatności, a bez niego chwila złożenia zamówienia. */
export const chwilaOplacenia = (z: Pick<Order, 'createdAt' | 'platnosc'>): Date =>
  new Date(z.platnosc?.potwierdzonoO ?? z.createdAt)

/** Opłacone zamówienia z kwartału, od najstarszej wpłaty. */
function zKwartalu(
  zamowienia: readonly ZamowienieDoLimitu[],
  kwartal: KwartalSklepu,
): ZamowienieDoLimitu[] {
  return zamowienia
    .filter((z) => (STANY_OPLACONE as readonly string[]).includes(z.status))
    .filter((z) => {
      const kiedy = chwilaOplacenia(z).getTime()
      return kiedy >= kwartal.od.getTime() && kiedy < kwartal.do.getTime()
    })
    .sort((a, b) => chwilaOplacenia(a).getTime() - chwilaOplacenia(b).getTime())
}

function poziom(ulamek: number | null): PoziomLimitu {
  if (ulamek === null) return 'brak-limitu'
  if (ulamek > 1) return 'przekroczony'
  return ulamek >= PROG_OSTRZEZENIA ? 'blisko' : 'w-normie'
}

/** Przychód w bieżącym kwartale (czas polski) na tle limitu. Czysta funkcja. */
export function policzLimit(
  zamowienia: readonly ZamowienieDoLimitu[],
  limitGrosze: number | null | undefined,
  teraz: Date,
): StanLimitu {
  const kwartal = kwartalSklepu(teraz)
  const limit = typeof limitGrosze === 'number' && limitGrosze > 0 ? limitGrosze : null
  let suma = 0
  let przekroczonoO: string | null = null
  const wKwartale = zKwartalu(zamowienia, kwartal)
  for (const z of wKwartale) {
    suma += z.amount ?? 0
    if (limit !== null && przekroczonoO === null && suma > limit) {
      przekroczonoO = chwilaOplacenia(z).toISOString()
    }
  }
  const ulamek = limit === null ? null : suma / limit
  return {
    kwartal,
    przychodGrosze: suma,
    limitGrosze: limit,
    zamowien: wKwartale.length,
    ulamek,
    poziom: poziom(ulamek),
    przekroczonoO,
  }
}

/**
 * Stan licznika do pulpitu albo `null`, gdy sprzedawca nie zaznaczył sprzedaży bez firmy.
 * Czyta z pominięciem kontroli dostępu — wołaj tylko z widoku, który sprawdził administratora.
 */
export async function pobierzStanLimitu(
  payload: Payload,
  teraz = new Date(),
): Promise<StanLimitu | null> {
  const ustawienia = await payload.findGlobal({
    slug: 'ustawienia-sklepu',
    depth: 0,
    overrideAccess: true,
  })
  const bezFirmy = ustawienia.bezFirmy
  if (!bezFirmy?.wlaczone) return null

  const { od, do: doChwili } = kwartalSklepu(teraz)
  const zakres = { greater_than_equal: od.toISOString(), less_than: doChwili.toISOString() }
  const wynik = await payload.find({
    collection: 'orders',
    where: {
      and: [
        { status: { in: STANY_OPLACONE } },
        {
          or: [
            { 'platnosc.potwierdzonoO': zakres },
            {
              and: [{ 'platnosc.potwierdzonoO': { exists: false } }, { createdAt: zakres }],
            },
          ],
        },
      ],
    },
    depth: 0,
    limit: MAKS_ZAMOWIEN_KWARTALU,
    sort: 'createdAt',
    overrideAccess: true,
    select: { amount: true, createdAt: true, platnosc: true, status: true },
  })
  return policzLimit(wynik.docs as ZamowienieDoLimitu[], bezFirmy.limitKwartalnyGroszy, teraz)
}
