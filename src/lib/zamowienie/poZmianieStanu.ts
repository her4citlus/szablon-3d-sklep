/**
 * Skutki zmiany stanu zamówienia, wspólne dla obu dróg: zapisu przez `payload.update` (hook
 * `poZmianieStatusu`) i przycisków panelu (warunkowy `UPDATE`, `src/panel/zamowienie/przejscie.ts`).
 * Wywołuje je tylko strona, która faktycznie wykonała przejście — raz na zmianę stanu.
 *
 * - opłacone: transakcje „succeeded” i e-mail (`poOplaceniu`);
 * - w druku: filament odjęty ze stanu szpul (`src/lib/szpule/odejmowanie.ts`, raz na zamówienie);
 * - wysłane: e-mail z numerem przesyłki;
 * - anulowane: otwarte transakcje zamknięte, koszyk nieopłaconego zamówienia zwolniony, e-mail.
 *
 * Błędy skutków są logowane i nie cofają zmiany stanu.
 */
import type { Payload } from 'payload'

import { zwolnijUzycieKodu } from '@/lib/kody/uzycie'
import { zamknijOtwartePlatnosci } from '@/platnosci/zamykaniePlatnosci'
import type { Order } from '@/payload-types'
import { odejmijFilamentZamowienia } from '@/lib/szpule/odejmowanie'
import { wyslijPoAnulowaniu, wyslijPoWysylce } from './poczta'
import { poOplaceniu } from './poOplaceniu'
import type { StatusZamowienia } from './statusy'
import { zwolnijKoszyk } from './zajecieKoszyka'

const idZ = (w: unknown): number | string | null => {
  if (typeof w === 'number' || typeof w === 'string') return w
  if (w && typeof w === 'object' && 'id' in w) return (w as { id: number | string }).id
  return null
}

async function poAnulowaniu(payload: Payload, zamowienie: Order, z: StatusZamowienia) {
  const byloOplacone = z !== 'oczekuje-na-platnosc'
  // Najpierw otwarta sesja u dostawcy (np. Stripe), żeby klient nie zapłacił za anulowane.
  await zamknijOtwartePlatnosci(payload, zamowienie.id)
  await payload.update({
    collection: 'transactions',
    where: {
      and: [{ order: { equals: zamowienie.id } }, { status: { in: ['pending', 'processing'] } }],
    },
    data: { status: 'cancelled' },
    overrideAccess: true,
    depth: 0,
  })
  // Koszyk wraca do klienta tylko, gdy nic nie zapłacił — może wtedy zamówić jeszcze raz.
  const koszykId = idZ(zamowienie.koszyk)
  if (!byloOplacone && koszykId != null) await zwolnijKoszyk(payload, koszykId)
  if (!byloOplacone) await zwolnijUzycieKodu(payload, zamowienie.id)
  await wyslijPoAnulowaniu(payload, zamowienie, byloOplacone)
}

export async function skutkiZmianyStanu(
  payload: Payload,
  zamowienie: Order,
  z: StatusZamowienia,
  na: StatusZamowienia,
): Promise<void> {
  try {
    if (na === 'oplacone') {
      await poOplaceniu(payload, zamowienie.id, { zAnulowanego: z === 'anulowane' })
    }
    if (na === 'w-druku') await odejmijFilamentZamowienia(payload, zamowienie)
    if (na === 'wyslane') await wyslijPoWysylce(payload, zamowienie)
    if (na === 'anulowane') await poAnulowaniu(payload, zamowienie, z)
  } catch (blad) {
    payload.logger.error({
      err: blad,
      msg: `Zamówienie ${zamowienie.numer ?? zamowienie.id}: błąd skutków zmiany stanu na „${na}”.`,
    })
  }
}
