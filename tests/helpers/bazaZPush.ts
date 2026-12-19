/**
 * Tylko dla testów (tests/int/baza/migracje.int.spec.ts): tworzy w PUSTEJ bazie z `DATABASE_URL`
 * schemat obecnego kodu tak, jak robił to tryb „push” Payload sprzed migracji — z tym samym
 * znacznikiem w `payload_migrations` (`dev`, batch -1). Taką bazę `pnpm aktualizuj` ma przyjąć.
 *
 * Uruchomienie: `payload run tests/helpers/bazaZPush.ts` z `DATABASE_URL=file:<plik tymczasowy>`.
 * Na bazie, która ma już jakiekolwiek tabele, odmawia (kod 1) — nie dotknie prawdziwego sklepu.
 */
import config from '@payload-config'
import type { SQLiteAdapter } from '@payloadcms/db-sqlite'
import { getPayload } from 'payload'

process.env.PAYLOAD_MIGRATING = 'true'

async function main(): Promise<number> {
  const payload = await getPayload({ config })
  const adapter = payload.db as unknown as SQLiteAdapter
  const { rows } = await adapter.client.execute(
    "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
  )
  if (Number(rows[0]?.n ?? 0) > 0) {
    console.error('Baza nie jest pusta — tworzę schemat „push” tylko w pustej bazie.')
    return 1
  }
  const { pushSchema } = adapter.requireDrizzleKit()
  const { apply } = await pushSchema(adapter.schema, adapter.drizzle as never)
  await apply()
  await adapter.client.execute(
    "INSERT INTO payload_migrations (name, batch, updated_at, created_at) VALUES ('dev', -1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))",
  )
  console.log('BAZA_Z_PUSH gotowa')
  return 0
}

try {
  process.exit(await main())
} catch (blad) {
  console.error(blad instanceof Error ? blad.message : blad)
  process.exit(1)
}
