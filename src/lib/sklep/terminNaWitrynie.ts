/**
 * Termin wysyłki na stronach witryny (Server Components): strona produktu i formularz zamówienia.
 * Osobny plik, bo sięga po `@payload-config`. `./kolejkaDruku` jest importowane przez składanie
 * zamówienia, a ono należy do konfiguracji Payload (endpoint zamówienia) — gdyby `./kolejkaDruku`
 * samo importowało konfigurację, powstałby cykl.
 */
import configPromise from '@payload-config'
import { unstable_cache } from 'next/cache'
import { getPayload } from 'payload'

import { planWysylkiSklepu, sztukDoDruku } from './kolejkaDruku'
import { przewidywanaWysylka, zdanieOTerminie, type PlanWysylki } from './terminWysylki'
import type { Ustawienia } from './typy'

/** Strony witryny biorą sumę z kolejki najwyżej sprzed tylu sekund (zamówienie liczy ją świeżo). */
const ODSWIEZ_KOLEJKE_S = 60

/** Suma dla stron witryny: jedno zapytanie na minutę zamiast jednego na każde wejście na produkt. */
const sztukDoDrukuZCache = unstable_cache(
  async () => sztukDoDruku(await getPayload({ config: configPromise })),
  ['sklep', 'kolejka-druku'],
  { revalidate: ODSWIEZ_KOLEJKE_S },
)

/** Plan wysyłki dla witryny albo null (funkcja wyłączona w panelu albo błąd bazy). */
export async function pobierzPlanWysylki(
  ustawienia: Pick<Ustawienia, 'czasRealizacji' | 'tresci'>,
): Promise<PlanWysylki | null> {
  if (ustawienia.tresci.drukDziennie == null) return null
  return planWysylkiSklepu(
    await getPayload({ config: configPromise }),
    ustawienia,
    sztukDoDrukuZCache,
  )
}

/** „Zamów dziś, wyślemy około …” dla jednej sztuki albo null (wtedy stały Czas realizacji). */
export async function terminNaStronieProduktu(
  ustawienia: Pick<Ustawienia, 'czasRealizacji' | 'tresci'>,
): Promise<string | null> {
  const plan = await pobierzPlanWysylki(ustawienia)
  return plan ? zdanieOTerminie(przewidywanaWysylka(plan, 1), plan.dzis) : null
}
