/**
 * Licznik użyć kodu rabatowego — tylko warunkowe UPDATE z warunkiem w samym zapytaniu, jak
 * `src/lib/zamowienie/zajecieKoszyka.ts` i `src/platnosci/przejscieStanu.ts`:
 *
 * - `zajmijUzycieKodu`: UPDATE kody SET uzycia = uzycia + 1 WHERE id = ? AND aktywny AND w terminie
 *   AND (limit IS NULL OR uzycia < limit) RETURNING id. SQLite wykonuje zapisy po kolei, więc
 *   z równoległych zamówień o ostatnie użycie wiersz dostaje dokładnie jedno; pozostałe są wycofywane.
 *   Na Postgresie to samo zapytanie czeka na blokadę wiersza i ponownie sprawdza warunek.
 * - `zwolnijUzycieKodu`: najpierw zdejmuje znacznik „użycie zajęte” z zamówienia (warunkowo), a tylko
 *   wywołanie, które go zdjęło, odejmuje 1 od licznika — wielokrotne wywołanie nic nie psuje.
 * - `przywrocUzycieKodu`: anulowane zamówienie jednak opłacone (spóźniona wpłata) znów liczy się
 *   do użyć — bez sprawdzania limitu, bo klient już zapłacił i dostał darmową dostawę.
 */
import { and, eq, gte, isNotNull, isNull, lt, lte, or, sql } from '@payloadcms/db-sqlite/drizzle'
import type { SQLiteAdapter } from '@payloadcms/db-sqlite'
import type { Payload } from 'payload'

import type { IdDokumentu } from '@/lib/zamowienie/typy'

// Tabele drizzle nie mają typów kolumn dla kolekcji z konfiguracji — kolumny sprawdzamy przy starcie.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Tabela = any

const KOLUMNY_KODOW = ['id', 'uzycia', 'limitUzyc', 'aktywny', 'waznyOd', 'waznyDo', 'updatedAt']
const KOLUMNY_ZAMOWIEN = ['id', 'kodRabatowy_uzycieZajete', 'kodRabatowy_kodId', 'kodRabatowy_kod']

function tabele(payload: Payload): { adapter: SQLiteAdapter; kody: Tabela; zamowienia: Tabela } {
  const adapter = payload.db as unknown as SQLiteAdapter
  const kody = adapter.tables.kody_rabatowe
  const zamowienia = adapter.tables.orders
  if (!kody || !zamowienia)
    throw new Error('Brak tabeli kody_rabatowe albo orders w adapterze bazy')
  const brak = [
    ...KOLUMNY_KODOW.filter((k) => !(k in kody)),
    ...KOLUMNY_ZAMOWIEN.filter((k) => !(k in zamowienia)),
  ]
  if (brak.length > 0) throw new Error(`Brak kolumn kodów rabatowych: ${brak.join(', ')}`)
  return { adapter, kody, zamowienia }
}

/**
 * Zajmuje jedno użycie kodu dla zamówienia. `false` — kod przestał działać (wyczerpany, wyłączony,
 * po terminie) albo go usunięto; zamówienie trzeba wtedy wycofać.
 */
export async function zajmijUzycieKodu(
  payload: Payload,
  argumenty: { zamowienieId: IdDokumentu; kodId: IdDokumentu; teraz?: Date },
): Promise<boolean> {
  const { adapter, kody, zamowienia } = tabele(payload)
  const teraz = (argumenty.teraz ?? new Date()).toISOString()
  const zajete = await adapter.drizzle
    .update(kody)
    .set({ uzycia: sql`coalesce(${kody.uzycia}, 0) + 1`, updatedAt: teraz })
    .where(
      and(
        eq(kody.id, argumenty.kodId),
        eq(kody.aktywny, true),
        or(isNull(kody.limitUzyc), lt(sql`coalesce(${kody.uzycia}, 0)`, kody.limitUzyc)),
        or(isNull(kody.waznyOd), lte(kody.waznyOd, teraz)),
        or(isNull(kody.waznyDo), gte(kody.waznyDo, teraz)),
      ),
    )
    .returning({ id: kody.id })
  if (zajete.length !== 1) return false
  try {
    await adapter.drizzle
      .update(zamowienia)
      .set({ kodRabatowy_uzycieZajete: true })
      .where(eq(zamowienia.id, argumenty.zamowienieId))
  } catch (e) {
    // Bez znacznika w zamówieniu nikt by tego użycia nie oddał: cofamy licznik od razu.
    await adapter.drizzle
      .update(kody)
      .set({ uzycia: sql`max(coalesce(${kody.uzycia}, 0) - 1, 0)` })
      .where(eq(kody.id, argumenty.kodId))
    throw e
  }
  return true
}

/**
 * Wykonuje krok licznika użyć bez przerywania wołającego (webhook, zmiana stanu, płatność):
 * błąd trafia do logu z numerem zamówienia, a zamówienie idzie dalej.
 */
async function bezPrzerywania(
  payload: Payload,
  zamowienieId: IdDokumentu,
  opis: string,
  krok: () => Promise<void>,
): Promise<void> {
  try {
    await krok()
  } catch (e) {
    payload.logger.error({ err: e, zamowienieId }, `Kod rabatowy: nie udało się ${opis}`)
  }
}

/** Oddaje użycie kodu zajęte przez zamówienie (anulowanie nieopłaconego, wycofanie). Idempotentne. */
export async function zwolnijUzycieKodu(
  payload: Payload,
  zamowienieId: IdDokumentu,
): Promise<void> {
  await bezPrzerywania(payload, zamowienieId, 'oddać użycia', () => zwolnij(payload, zamowienieId))
}

async function zwolnij(payload: Payload, zamowienieId: IdDokumentu): Promise<void> {
  const { adapter, kody, zamowienia } = tabele(payload)
  const zwolnione: { kodId: IdDokumentu | null }[] = await adapter.drizzle
    .update(zamowienia)
    .set({ kodRabatowy_uzycieZajete: false })
    .where(and(eq(zamowienia.id, zamowienieId), eq(zamowienia.kodRabatowy_uzycieZajete, true)))
    .returning({ kodId: zamowienia.kodRabatowy_kodId })
  const kodId = zwolnione[0]?.kodId
  if (kodId == null) return
  await adapter.drizzle
    .update(kody)
    .set({
      uzycia: sql`max(coalesce(${kody.uzycia}, 0) - 1, 0)`,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(kody.id, kodId))
}

/** Anulowane zamówienie z kodem jednak opłacone: użycie wraca do licznika (bez limitu). */
export async function przywrocUzycieKodu(
  payload: Payload,
  zamowienieId: IdDokumentu,
): Promise<void> {
  await bezPrzerywania(payload, zamowienieId, 'policzyć użycia po płatności', () =>
    przywroc(payload, zamowienieId),
  )
}

async function przywroc(payload: Payload, zamowienieId: IdDokumentu): Promise<void> {
  const { adapter, kody, zamowienia } = tabele(payload)
  const przywrocone: { kodId: IdDokumentu | null }[] = await adapter.drizzle
    .update(zamowienia)
    .set({ kodRabatowy_uzycieZajete: true })
    .where(
      and(
        eq(zamowienia.id, zamowienieId),
        or(
          eq(zamowienia.kodRabatowy_uzycieZajete, false),
          isNull(zamowienia.kodRabatowy_uzycieZajete),
        ),
        isNotNull(zamowienia.kodRabatowy_kodId),
      ),
    )
    .returning({ kodId: zamowienia.kodRabatowy_kodId })
  const kodId = przywrocone[0]?.kodId
  if (kodId == null) return
  await adapter.drizzle
    .update(kody)
    .set({ uzycia: sql`coalesce(${kody.uzycia}, 0) + 1`, updatedAt: new Date().toISOString() })
    .where(eq(kody.id, kodId))
}
