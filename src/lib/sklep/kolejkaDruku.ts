/**
 * Kolejka druku dla przewidywanego terminu wysyłki (`./terminWysylki`). Tylko serwer: liczy sztuki
 * z zamówień opłaconych, jeszcze niewydrukowanych — te same dane co „Kolejka druku” na pulpicie
 * (`zbudujKolejke`, kolumna „Do druku”). Strony witryny trzymają sumę w cache przez minutę
 * (`./terminNaWitrynie`); „dziś” liczy się zawsze na nowo, a składanie zamówienia czyta kolejkę
 * bez cache. Do klienta trafia tylko suma sztuk, nie zamówienia.
 * Bez importu `@payload-config`: ten plik jest importowany przez składanie zamówienia, które należy do
 * konfiguracji Payload (endpoint zamówienia) — import konfiguracji tutaj zrobiłby cykl.
 */
import type { Payload } from 'payload'

import { zbudujKolejke } from '@/panel/pulpit/dane'
import { planWysylki, przewidywanaWysylka, type PlanWysylki } from './terminWysylki'
import { tresciZUstawien } from './tresci'
import type { Ustawienia } from './typy'

/** Ta sama górna granica co na pulpicie — zapytanie ma być szybkie także w dużym sklepie. */
const MAKS_ZAMOWIEN = 2000

/**
 * Sztuki z zamówień opłaconych, czekających na druk (status „opłacone”; zamówienia „w druku” już
 * zeszły z kolejki). Przy więcej niż MAKS_ZAMOWIEN zamówień suma byłaby za mała — wtedy ostrzeżenie.
 */
export async function sztukDoDruku(payload: Payload): Promise<number> {
  const wynik = await payload.find({
    collection: 'orders',
    where: { status: { equals: 'oplacone' } },
    sort: 'createdAt',
    depth: 0,
    limit: MAKS_ZAMOWIEN,
    pagination: false,
    overrideAccess: true,
  })
  if (wynik.docs.length >= MAKS_ZAMOWIEN) {
    payload.logger.warn({
      msg: `Kolejka druku: ponad ${MAKS_ZAMOWIEN} opłaconych zamówień, termin wysyłki może wyjść za krótki.`,
    })
  }
  return zbudujKolejke(wynik.docs).reduce((suma, pozycja) => suma + pozycja.doDruku, 0)
}

/**
 * Plan wysyłki albo null (funkcja wyłączona w panelu albo błąd bazy — wtedy witryna pokazuje stały
 * Czas realizacji, a błąd idzie do logu). `ustawienia` to już przeczytane ustawienia witryny.
 */
export async function planWysylkiSklepu(
  payload: Payload,
  ustawienia: Pick<Ustawienia, 'czasRealizacji' | 'tresci'>,
  liczKolejke: () => Promise<number> = () => sztukDoDruku(payload),
  teraz = new Date(),
): Promise<PlanWysylki | null> {
  const dziennie = ustawienia.tresci.drukDziennie
  if (dziennie == null) return null
  try {
    return planWysylki({
      teraz,
      sztukWKolejce: await liczKolejke(),
      dziennie,
      odDni: ustawienia.czasRealizacji.odDni,
    })
  } catch (blad) {
    payload.logger.error({
      err: blad,
      msg: 'Nie udało się policzyć kolejki druku do terminu wysyłki.',
    })
    return null
  }
}

/**
 * Dzień wysyłki („RRRR-MM-DD”) do zapisania w nowym zamówieniu z `sztuk` rzeczami albo null.
 * Błąd nie blokuje zamówienia — termin jest informacją, nie warunkiem.
 */
export async function terminWysylkiZamowienia(
  payload: Payload,
  sztuk: number,
): Promise<string | null> {
  try {
    const plan = await planWysylkiZBazy(payload)
    return plan ? przewidywanaWysylka(plan, sztuk) : null
  } catch (blad) {
    payload.logger.error({ err: blad, msg: 'Nie udało się policzyć terminu wysyłki zamówienia.' })
    return null
  }
}

/** Wersja dla składania zamówienia: ustawienia świeżo z bazy, bez cache witryny. */
export async function planWysylkiZBazy(payload: Payload): Promise<PlanWysylki | null> {
  const u = await payload.findGlobal({ slug: 'ustawienia-sklepu', depth: 0, overrideAccess: true })
  return planWysylkiSklepu(payload, {
    czasRealizacji: { odDni: u.czasRealizacji.odDni, doDni: u.czasRealizacji.doDni },
    tresci: tresciZUstawien(u.tresci),
  })
}
