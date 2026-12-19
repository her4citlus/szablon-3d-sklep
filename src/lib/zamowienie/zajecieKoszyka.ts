/**
 * Atomowe „zajęcie” koszyka przez zamówienie: UPDATE carts SET purchased_at = ? WHERE id = ? AND
 * purchased_at IS NULL RETURNING id. Dwa równoległe zamówienia z różnymi kluczami idempotencji (np. dwie
 * karty przeglądarki) nie mogą więc oba wykorzystać tego samego koszyka — wygrywa jedno.
 * Działanie na SQLite i Postgresie jak w `src/platnosci/przejscieStanu.ts` (warunek w samym UPDATE).
 */
import { and, eq, isNull } from '@payloadcms/db-sqlite/drizzle'
import type { SQLiteAdapter } from '@payloadcms/db-sqlite'
import type { Payload } from 'payload'

import type { IdDokumentu } from './typy'

function tabelaKoszykow(payload: Payload) {
  const adapter = payload.db as unknown as SQLiteAdapter
  const tabela = adapter.tables.carts
  if (!tabela) throw new Error('Brak tabeli carts w adapterze bazy')
  return { adapter, tabela }
}

/** `true`, gdy to wywołanie zajęło koszyk; `false`, gdy był już zajęty (zamówiony). */
export async function zajmijKoszyk(payload: Payload, koszykId: IdDokumentu): Promise<boolean> {
  const { adapter, tabela } = tabelaKoszykow(payload)
  const teraz = new Date().toISOString()
  const zmienione = await adapter.drizzle
    .update(tabela)
    .set({ purchasedAt: teraz, updatedAt: teraz })
    .where(and(eq(tabela.id, koszykId), isNull(tabela.purchasedAt)))
    .returning({ id: tabela.id })
  return zmienione.length === 1
}

/** Zwalnia koszyk po nieudanym starcie płatności albo anulowaniu, żeby klient mógł zamówić ponownie. */
export async function zwolnijKoszyk(payload: Payload, koszykId: IdDokumentu): Promise<void> {
  const { adapter, tabela } = tabelaKoszykow(payload)
  await adapter.drizzle
    .update(tabela)
    .set({ purchasedAt: null, updatedAt: new Date().toISOString() })
    .where(eq(tabela.id, koszykId))
}
