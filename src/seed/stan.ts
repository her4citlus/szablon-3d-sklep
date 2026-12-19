/**
 * Stan instalacji dla kreatora `pnpm pierwszy-start` (narzedzia/pierwszy-start.mjs): ile jest kont
 * administratora i produktów. Wypisuje jeden wiersz `STAN_INSTALACJI {…}` i niczego nie zmienia
 * (także schematu bazy: kreator uruchamia wcześniej `pnpm aktualizuj`).
 */
import config from '@payload-config'
import { getPayload } from 'payload'

process.env.PAYLOAD_MIGRATING = 'true'

try {
  const payload = await getPayload({ config })
  const administratorzy = await payload.count({
    collection: 'users',
    where: { roles: { in: ['admin'] } },
    overrideAccess: true,
  })
  const produkty = await payload.count({ collection: 'products', overrideAccess: true })
  console.log(
    `STAN_INSTALACJI ${JSON.stringify({ administratorzy: administratorzy.totalDocs, produkty: produkty.totalDocs })}`,
  )
  process.exit(0)
} catch (blad) {
  console.error('Nie udało się odczytać stanu bazy:', blad instanceof Error ? blad.message : blad)
  process.exit(1)
}
