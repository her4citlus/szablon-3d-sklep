/**
 * Tylko dla testów (tests/int/baza/migracjaSpraw.int.spec.ts): tworzy w PUSTEJ bazie z `DATABASE_URL`
 * schemat sklepu w wersji 1.0.0 — wykonuje samą migrację bazową i zapisuje ją jako wykonaną, tak jak
 * zostawia bazę `pnpm aktualizuj` w wersji 1.0.0. Na takiej bazie test sprawdza kolejne migracje.
 *
 * Uruchomienie: `payload run tests/helpers/bazaWersji1.ts` z `DATABASE_URL=file:<plik tymczasowy>`.
 * Na bazie, która ma już jakiekolwiek tabele, odmawia (kod 1) — nie dotknie prawdziwego sklepu.
 */
import config from '@payload-config'
import type { SQLiteAdapter } from '@payloadcms/db-sqlite'
import { createLocalReq, getPayload } from 'payload'

import { migrations } from '@/migrations'

process.env.PAYLOAD_MIGRATING = 'true'

async function main(): Promise<number> {
  const payload = await getPayload({ config })
  const adapter = payload.db as unknown as SQLiteAdapter
  const { rows } = await adapter.client.execute(
    "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
  )
  if (Number(rows[0]?.n ?? 0) > 0) {
    console.error('Baza nie jest pusta — schemat wersji 1.0.0 tworzę tylko w pustej bazie.')
    return 1
  }
  const bazowa = migrations[0]!
  const req = await createLocalReq({}, payload)
  await bazowa.up({ db: adapter.drizzle, payload, req } as never)
  await adapter.client.execute({
    sql: "INSERT INTO payload_migrations (name, batch, updated_at, created_at) VALUES (?, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))",
    args: [bazowa.name],
  })
  console.log('BAZA_WERSJI_1 gotowa')
  return 0
}

try {
  process.exit(await main())
} catch (blad) {
  console.error(blad instanceof Error ? blad.message : blad)
  process.exit(1)
}
