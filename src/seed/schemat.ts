/**
 * Aktualizacja bazy sklepu po wgraniu nowej wersji: `pnpm aktualizuj` (to samo: `pnpm baza:aktualizuj`).
 *
 * Schemat bazy zmieniają tylko wersjonowane migracje z `src/migrations` (Payload ma wyłączony tryb
 * „push”, także w `next dev`). Polecenie:
 *
 * 1. Rozpoznaje bazę: pusta, z migracjami albo „z push” (utworzona przed migracjami: ma tabele,
 *    ale żadnej wykonanej migracji).
 * 2. Przed pierwszą zmianą zapisuje kopię całej bazy obok niej (`…-przed-aktualizacja-<czas>.db`).
 * 3. Bazę z migracjami: wykonuje zaległe migracje po kolei (każda zapisana w `payload_migrations`).
 *    Pustą: wykonuje wszystkie.
 * 4. Bazę z push przyjmuje: doprowadza jej schemat do migracji bazowej (odtworzonej z jej pliku
 *    `.json`) ostrożnym dopasowaniem
 *    (puste stare tabele usuwa, tabel z danymi bez zgody nie rusza, przerywa, gdy zmiana usunęłaby
 *    dane), oznacza migrację bazową jako wykonaną bez ruszania danych i wykonuje resztę migracji.
 * 5. Na końcu sprawdza, że schemat bazy zgadza się z kodem sklepu.
 *
 * Słowa: `sprawdz` — sam plan, bez żadnej zmiany; `przenies-stare-tabele` — zgoda na przeniesienie
 * starych tabel z danymi do osobnego pliku obok bazy (tylko przy przyjmowaniu bazy z push);
 * `bez-kopii` — zgoda na zmiany bez kopii, tylko dla bazy spoza pliku (libsql://), której
 * polecenie nie umie skopiować.
 * Nic nie pyta w terminalu. Ponowne uruchomienie jest bezpieczne: kończy się „Nic nie zmieniono”.
 */
import fs from 'node:fs'
import path from 'node:path'

import config from '@payload-config'
import type { SQLiteAdapter } from '@payloadcms/db-sqlite'
import { createLocalReq, getPayload, type Payload } from 'payload'

import { POLECENIE_AKTUALIZACJI, zalegleMigracje, type WierszMigracji } from '@/lib/baza/migracje'
import { migrations } from '@/migrations'

import {
  cytujSql,
  planStarychTabel,
  plikObokBazy,
  poleceniaBezPowtorzonychIndeksow,
  rodzajBazy,
  sciezkaPlikuBazy,
  tekstSql,
  type PlanStarychTabel,
  type TabelaBazy,
} from './planAktualizacji'
import { czyWiernyZapis, tabeleZZapisu, type ZapisSchematu } from './schematMigracjiBazowej'

// Payload nie łączy się wtedy z bazą w trybie „push” (push i tak jest wyłączony w konfiguracji).
process.env.PAYLOAD_MIGRATING = 'true'

const ARGUMENTY = new Set(process.argv.slice(2))
const PRZENIES = ARGUMENTY.has('przenies-stare-tabele')
const TYLKO_SPRAWDZ = ARGUMENTY.has('sprawdz')
/** Zgoda na zmiany bez kopii — tylko dla bazy spoza pliku, której polecenie nie umie skopiować. */
const BEZ_KOPII = ARGUMENTY.has('bez-kopii')
/** Ślad przebudowy tabeli przez drizzle-kit (`__new_<tabela>`), która przerwała się w połowie. */
const PRZERWANA_PRZEBUDOWA = /^__new_/
/** Ile razy najwyżej powtarzamy dopasowanie bazy z push (drizzle-kit czasem robi to na raty). */
const MAKS_PRZEBIEGOW_DOPASOWANIA = 5

type Wiersze = Record<string, unknown>[]

/** Wynik porównania schematu z drizzle-kit (pushSQLiteSchema). */
interface PorownanieSchematu {
  hasDataLoss: boolean
  warnings: string[]
  statementsToExecute: string[]
}

interface Baza {
  payload: Payload
  adapter: SQLiteAdapter
  sql: (zapytanie: string) => Promise<Wiersze>
  log: Payload['logger']
}

class BladAktualizacji extends Error {}

async function tabeleBazy({ sql }: Baza): Promise<TabelaBazy[]> {
  const nazwy = (
    await sql("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
  ).map((w) => String(w.name))
  const wynik: TabelaBazy[] = []
  for (const nazwa of nazwy) {
    const [wiersz] = await sql(`SELECT count(*) AS n FROM ${cytujSql(nazwa)}`)
    wynik.push({ nazwa, wiersze: Number(wiersz?.n ?? 0) })
  }
  return wynik
}

async function wierszeMigracji(baza: Baza, tabele: TabelaBazy[]): Promise<WierszMigracji[]> {
  if (!tabele.some((t) => t.nazwa === 'payload_migrations')) return []
  return (await baza.sql('SELECT name, batch FROM payload_migrations')).map((w) => ({
    name: String(w.name),
    batch: Number(w.batch),
  }))
}

/** Tabele drizzle, do których porównujemy bazę: kodu sklepu albo migracji bazowej. */
type SchematDrizzle = Record<string, unknown>

/** Porównanie schematu (domyślnie: kodu sklepu) z bazą, bez zmian w bazie. */
async function porownajSchemat(
  { adapter }: Baza,
  schemat: SchematDrizzle = adapter.schema,
): Promise<PorownanieSchematu> {
  const { pushSchema } = adapter.requireDrizzleKit()
  // Typy Payload nie opisują `statementsToExecute`, choć drizzle-kit (pushSQLiteSchema) je zwraca.
  return (await pushSchema(schemat, adapter.drizzle as never)) as unknown as PorownanieSchematu
}

/**
 * Schemat migracji bazowej (z jej pliku `.json`) jako tabele drizzle. Do niego dopasowujemy bazę
 * z push — a nie do kodu, bo późniejsze migracje mogą przenosić dane (np. znaczniki „płatność do
 * sprawdzenia” do osobnych spraw), czego samo dopasowanie do kodu by nie zrobiło. Odmawia, gdy
 * odtworzenie z pliku nie jest wierne.
 */
async function schematMigracjiBazowej({ adapter }: Baza): Promise<SchematDrizzle> {
  const plik = path.join(adapter.migrationDir, `${migrations[0]!.name}.json`)
  if (!fs.existsSync(plik)) throw new BladAktualizacji(`Brak pliku migracji bazowej: ${plik}`)
  const kit = adapter.requireDrizzleKit()
  const zapis = JSON.parse(fs.readFileSync(plik, 'utf8')) as ZapisSchematu
  const tabele = tabeleZZapisu(zapis)
  if (!(await czyWiernyZapis(kit as never, zapis, tabele))) {
    throw new BladAktualizacji(
      `Nie umiem odtworzyć schematu migracji bazowej z ${plik}. Niczego nie zmieniłem. Zgłoś to autorowi szablonu.`,
    )
  }
  return tabele
}

async function przeniesDoArchiwum(baza: Baza, tabele: TabelaBazy[], plik: string): Promise<void> {
  await baza.sql(`ATTACH DATABASE ${tekstSql(plik)} AS archiwum`)
  try {
    for (const { nazwa, wiersze } of tabele) {
      await baza.sql(
        `CREATE TABLE archiwum.${cytujSql(nazwa)} AS SELECT * FROM main.${cytujSql(nazwa)}`,
      )
      const [kopia] = await baza.sql(`SELECT count(*) AS n FROM archiwum.${cytujSql(nazwa)}`)
      if (Number(kopia?.n ?? -1) !== wiersze) {
        throw new BladAktualizacji(`Kopia tabeli ${nazwa} w archiwum ma inną liczbę wierszy.`)
      }
    }
  } finally {
    await baza.sql('DETACH DATABASE archiwum')
  }
}

async function usunStareTabele(baza: Baza, nazwy: string[]): Promise<void> {
  // Stare tabele wskazują na siebie kluczami obcymi; bez tego SQLite odmawia usunięcia w złej kolejności.
  await baza.sql('PRAGMA foreign_keys = OFF')
  try {
    for (const nazwa of nazwy) await baza.sql(`DROP TABLE IF EXISTS ${cytujSql(nazwa)}`)
  } finally {
    await baza.sql('PRAGMA foreign_keys = ON')
  }
}

function opiszStareTabele(log: Payload['logger'], plan: PlanStarychTabel): void {
  if (plan.puste.length > 0) {
    log.info(
      `Stare tabele bez danych do usunięcia (${plan.puste.length}): ${plan.puste.join(', ')}`,
    )
  }
  if (plan.zDanymi.length > 0) {
    const lista = plan.zDanymi.map((t) => `${t.nazwa} (wiersze: ${t.wiersze})`).join(', ')
    log.warn(`Stare tabele Z DANYMI (${plan.zDanymi.length}): ${lista}`)
  }
}

/** Kopia całej bazy obok niej, przed pierwszą zmianą. */
async function zrobKopie(baza: Baza, teraz: Date): Promise<void> {
  const plikBazy = sciezkaPlikuBazy(String(baza.adapter.clientConfig.url), process.cwd())
  if (!plikBazy) {
    if (!BEZ_KOPII) {
      throw new BladAktualizacji(
        [
          'Baza nie jest plikiem lokalnym, więc nie umiem zrobić jej kopii. Niczego nie zmieniłem.',
          'Zrób kopię sam, a potem uruchom:',
          `  ${POLECENIE_AKTUALIZACJI} bez-kopii`,
        ].join('\n'),
      )
    }
    baza.log.warn('Baza nie jest plikiem lokalnym: bez kopii (słowo „bez-kopii”).')
    return
  }
  const kopia = plikObokBazy(plikBazy, 'przed-aktualizacja', teraz)
  await baza.sql(`VACUUM INTO ${tekstSql(kopia)}`)
  baza.log.info(`Kopia bazy sprzed zmian: ${kopia}`)
}

/**
 * Dopasowanie bazy z push do schematu migracji bazowej: drizzle-kit porównuje bazę z tym schematem,
 * a my wykonujemy jego polecenia. Powtarzamy, aż nie zostanie nic do zrobienia (przy przebudowie
 * tabel drizzle-kit potrafi zostawić część zmian na następny przebieg). Każdy przebieg odmawia,
 * gdy zmiana usunęłaby dane.
 */
async function dopasujBazeZPush(baza: Baza, schemat: SchematDrizzle): Promise<number> {
  let wykonane = 0
  for (let przebieg = 1; przebieg <= MAKS_PRZEBIEGOW_DOPASOWANIA; przebieg += 1) {
    const porownanie = await porownajSchemat(baza, schemat)
    if (porownanie.statementsToExecute.length === 0) return wykonane
    if (porownanie.hasDataLoss) {
      throw new BladAktualizacji(
        [
          'Dopasowanie tabel obecnego sklepu usunęłoby dane. Tych zmian nie wykonałem:',
          ...porownanie.warnings,
          'Kopia bazy sprzed zmian leży obok bazy. Zgłoś ten komunikat autorowi szablonu.',
        ].join('\n'),
      )
    }
    // Zamiast porownanie.apply(): te same polecenia, ale odporne na powtórzony indeks.
    for (const polecenie of poleceniaBezPowtorzonychIndeksow(porownanie.statementsToExecute)) {
      await baza.sql(polecenie)
    }
    wykonane += porownanie.statementsToExecute.length
  }
  const zostalo = (await porownajSchemat(baza, schemat)).statementsToExecute.length
  if (zostalo > 0) {
    throw new BladAktualizacji(
      `Po ${MAKS_PRZEBIEGOW_DOPASOWANIA} przebiegach dopasowania zostało ${zostalo} zmian schematu. Zgłoś to autorowi szablonu.`,
    )
  }
  return wykonane
}

async function zapiszMigracje(baza: Baza, nazwa: string, przebieg: number): Promise<void> {
  await baza.payload.create({
    collection: 'payload-migrations',
    data: { name: nazwa, batch: przebieg },
    overrideAccess: true,
  })
}

/**
 * Zaległe migracje po kolei, jak `payload migrate`, ale bez pytań w terminalu i bez `process.exit`
 * w środku. SQLite w Payload działa tu bez transakcji (migracje SQLite przebudowują tabele
 * z wyłączonymi kluczami obcymi, czego w transakcji nie da się zrobić) — dlatego wcześniej kopia.
 */
async function wykonajMigracje(baza: Baza, nazwy: string[], przebieg: number): Promise<void> {
  const req = await createLocalReq({}, baza.payload)
  for (const nazwa of nazwy) {
    const migracja = migrations.find((m) => m.name === nazwa)
    if (!migracja) throw new BladAktualizacji(`Brak migracji ${nazwa} w src/migrations/index.ts.`)
    const start = Date.now()
    baza.log.info(`Zmiana bazy: ${nazwa}`)
    try {
      await migracja.up({ db: baza.adapter.drizzle, payload: baza.payload, req } as never)
    } catch (blad) {
      throw new BladAktualizacji(
        [
          `Zmiana bazy ${nazwa} nie powiodła się: ${blad instanceof Error ? blad.message : String(blad)}`,
          'Baza mogła zostać zmieniona częściowo. Przywróć kopię sprzed aktualizacji (leży obok bazy)',
          'i zgłoś ten komunikat autorowi szablonu.',
        ].join('\n'),
      )
    }
    try {
      await zapiszMigracje(baza, nazwa, przebieg)
    } catch (blad) {
      throw new BladAktualizacji(
        [
          `Zmiana bazy ${nazwa} została wykonana, ale nie udało się jej zapisać w tabeli migracji:`,
          blad instanceof Error ? blad.message : String(blad),
          'Ponowne uruchomienie wykonałoby ją drugi raz. Przywróć kopię sprzed aktualizacji',
          '(leży obok bazy) i zgłoś ten komunikat autorowi szablonu.',
        ].join('\n'),
      )
    }
    baza.log.info(`Gotowe: ${nazwa} (${Date.now() - start} ms)`)
  }
}

async function usunZnacznikPush(baza: Baza): Promise<void> {
  await baza.sql('DELETE FROM payload_migrations WHERE batch = -1')
}

async function sprawdzZgodnosc(baza: Baza): Promise<void> {
  const zostalo = (await porownajSchemat(baza)).statementsToExecute.length
  if (zostalo > 0) {
    throw new BladAktualizacji(
      [
        `Schemat bazy różni się od kodu sklepu (zmian do wykonania: ${zostalo}), choć wszystkie migracje są wykonane.`,
        'Niczego więcej nie zmieniam. Zgłoś ten komunikat autorowi szablonu.',
        'Deweloper: brakuje migracji po zmianie kolekcji (docs/WDROZENIE.md, „Nowa migracja”).',
      ].join('\n'),
    )
  }
}

/** Baza z push: przyjęcie (dopasowanie do migracji bazowej, oznaczenie, reszta migracji). */
async function przyjmijBazeZPush(baza: Baza, tabele: TabelaBazy[], teraz: Date): Promise<void> {
  const { log } = baza
  log.info('Baza pochodzi sprzed migracji (tryb „push”). Przyjmuję ją bez ruszania danych.')
  const przerwane = tabele.filter((t) => PRZERWANA_PRZEBUDOWA.test(t.nazwa))
  if (przerwane.length > 0) {
    throw new BladAktualizacji(
      [
        `Baza ma ślady przerwanej przebudowy tabel: ${przerwane.map((t) => t.nazwa).join(', ')}.`,
        'Niczego nie zmieniłem. Przywróć kopię sprzed poprzedniej próby aktualizacji (leży obok',
        'bazy, `…-przed-aktualizacja-<data>.db`) i uruchom polecenie ponownie.',
      ].join('\n'),
    )
  }
  const schemat = await schematMigracjiBazowej(baza)
  // „Stara” = nieznana migracji bazowej (do niej dopasowujemy). Tabela tylko z nowszego kodu też:
  // inaczej drizzle-kit pytałby w terminalu, czy brakująca tabela to jej nowa nazwa.
  const plan = planStarychTabel(tabele, Object.keys(schemat))
  opiszStareTabele(log, plan)
  if (TYLKO_SPRAWDZ) {
    const zmiany = (await porownajSchemat(baza, schemat)).statementsToExecute.length
    log.info(
      `Tryb „sprawdz”: niczego nie zmieniam. Zmian schematu do dopasowania: ${zmiany}` +
        ` (licząc usunięcie starych tabel). Potem oznaczę migrację bazową i wykonam ${migrations.length - 1} kolejnych.`,
    )
    return
  }
  if (plan.zDanymi.length > 0 && !PRZENIES) {
    throw new BladAktualizacji(
      [
        'Baza ma stare tabele z danymi, których obecny sklep już nie używa. Niczego nie zmieniłem.',
        'Zrób kopię (corepack pnpm backup), a potem uruchom:',
        `  ${POLECENIE_AKTUALIZACJI} przenies-stare-tabele`,
        'Ich dane trafią do osobnego pliku obok bazy, dopiero potem tabele znikną z bazy.',
      ].join('\n'),
    )
  }

  await zrobKopie(baza, teraz)
  if (plan.zDanymi.length > 0) {
    const plikBazy = sciezkaPlikuBazy(String(baza.adapter.clientConfig.url), process.cwd())
    if (!plikBazy) throw new BladAktualizacji('Przeniesienie starych tabel działa tylko dla pliku.')
    const archiwum = plikObokBazy(plikBazy, 'stare-tabele', teraz)
    await przeniesDoArchiwum(baza, plan.zDanymi, archiwum)
    log.info(`Dane starych tabel przeniesione do pliku: ${archiwum}`)
  }
  const stare = [...plan.puste, ...plan.zDanymi.map((t) => t.nazwa)]
  if (stare.length > 0) {
    await usunStareTabele(baza, stare)
    log.info(`Usunięto stare tabele: ${stare.length}.`)
  }
  const zmiany = await dopasujBazeZPush(baza, schemat)
  log.info(`Dopasowano schemat do migracji bazowej (zmian: ${zmiany}).`)

  await usunZnacznikPush(baza)
  await zapiszMigracje(baza, migrations[0]!.name, 1)
  log.info(`Oznaczono migrację bazową ${migrations[0]!.name} jako wykonaną (dane bez zmian).`)
  await wykonajMigracje(
    baza,
    migrations.slice(1).map((m) => m.name),
    2,
  )
}

async function aktualizuj(baza: Baza): Promise<string> {
  const { log } = baza
  const teraz = new Date()
  const tabele = await tabeleBazy(baza)
  const wykonane = await wierszeMigracji(baza, tabele)
  const rodzaj = rodzajBazy(tabele, wykonane)
  const wKodzie = migrations.map((m) => m.name)

  if (rodzaj === 'push') {
    await przyjmijBazeZPush(baza, tabele, teraz)
    if (TYLKO_SPRAWDZ) return 'Tryb „sprawdz”: nic nie zmieniono.'
    await sprawdzZgodnosc(baza)
    return 'Gotowe. Baza sklepu jest aktualna (przyjęta z wcześniejszej wersji, dane bez zmian).'
  }

  const zalegle = zalegleMigracje(wKodzie, wykonane)
  const znacznikPush = wykonane.some((w) => w.batch === -1)
  const nieznane = wykonane.filter((w) => w.batch > 0 && !wKodzie.includes(w.name))
  if (nieznane.length > 0) {
    log.warn(
      `Baza ma migracje, których ta wersja sklepu nie zna: ${nieznane.map((w) => w.name).join(', ')}.` +
        ' Czy wgrano starszą wersję sklepu na nowszą bazę?',
    )
  }
  if (TYLKO_SPRAWDZ) {
    log.info(`Tryb „sprawdz”: niczego nie zmieniam. Zaległe migracje: ${zalegle.length}.`)
    for (const nazwa of zalegle) log.info(`  - ${nazwa}`)
    return 'Tryb „sprawdz”: nic nie zmieniono.'
  }
  if (zalegle.length === 0 && !znacznikPush) {
    await sprawdzZgodnosc(baza)
    return 'Baza sklepu jest aktualna. Nic nie zmieniono.'
  }

  if (rodzaj === 'pusta') log.info('Baza jest pusta: tworzę wszystkie tabele.')
  else await zrobKopie(baza, teraz)
  if (znacznikPush) {
    // Ślad trybu „push” Payload; bez usunięcia `payload migrate` pytałby w terminalu o zgodę.
    await usunZnacznikPush(baza)
    log.info('Usunięto znacznik trybu „push” z tabeli migracji.')
  }
  const przebieg = Math.max(0, ...wykonane.map((w) => w.batch)) + 1
  await wykonajMigracje(baza, zalegle, przebieg)
  await sprawdzZgodnosc(baza)
  return `Gotowe. Baza sklepu jest aktualna (wykonane zmiany: ${zalegle.length}).`
}

async function main(): Promise<number> {
  const payload = await getPayload({ config })
  const adapter = payload.db as unknown as SQLiteAdapter
  const baza: Baza = {
    payload,
    adapter,
    log: payload.logger,
    sql: async (zapytanie) => (await adapter.client.execute(zapytanie)).rows as unknown as Wiersze,
  }
  try {
    payload.logger.info(await aktualizuj(baza))
    return 0
  } catch (blad) {
    if (!(blad instanceof BladAktualizacji)) throw blad
    payload.logger.error(blad.message)
    return 1
  }
}

try {
  process.exit(await main())
} catch (blad) {
  console.error('Aktualizacja bazy nie powiodła się:', blad instanceof Error ? blad.message : blad)
  process.exit(1)
}
