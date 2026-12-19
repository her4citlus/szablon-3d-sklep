/**
 * Tylko dla testów (tests/int/baza/migracjaSpraw.int.spec.ts): cofa NAJNOWSZĄ wykonaną migrację bazy
 * z `DATABASE_URL` — wywołuje jej `down` i usuwa jej wiersz z `payload_migrations`. Jak
 * `payload migrate:down`, ale bez transakcji (SQLite przebudowuje tabele z wyłączonymi kluczami
 * obcymi) i bez pytań w terminalu. Migracji bazowej nie cofa (kod 1).
 *
 * Uruchomienie: `payload run tests/helpers/cofnijMigracje.ts` z `DATABASE_URL=file:<plik tymczasowy>`.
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
    'SELECT name FROM payload_migrations WHERE batch > 0 ORDER BY batch DESC, name DESC LIMIT 1',
  )
  const nazwa = String(rows[0]?.name ?? '')
  const migracja = migrations.find((m) => m.name === nazwa)
  if (!migracja || migracja === migrations[0]) {
    console.error(`Nie cofam migracji „${nazwa}” (bazowa albo nieznana).`)
    return 1
  }
  const req = await createLocalReq({}, payload)
  await migracja.down({ db: adapter.drizzle, payload, req } as never)
  await adapter.client.execute({
    sql: 'DELETE FROM payload_migrations WHERE name = ?',
    args: [nazwa],
  })
  console.log(`COFNIETO ${nazwa}`)
  return 0
}

try {
  process.exit(await main())
} catch (blad) {
  console.error(blad instanceof Error ? blad.message : blad)
  process.exit(1)
}
