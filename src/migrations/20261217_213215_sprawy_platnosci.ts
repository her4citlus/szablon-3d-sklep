/**
 * Sprawy „płatność do sprawdzenia” jako osobne wpisy (kolekcja `sprawy-platnosci`) zamiast jednego
 * znacznika w zamówieniu (`orders.platnosc_do_wyjasnienia_*`), który każda nowa sprawa nadpisywała.
 *
 * `up`: tworzy tabelę z unikalnym indeksem `klucz`, PRZENOSI każdy istniejący znacznik zamówienia
 * jako pierwszy wpis sprawy (te same dane; nierozstrzygnięty; data utworzenia = data zgłoszenia),
 * sprawdza liczbę przeniesionych i dopiero wtedy usuwa stare kolumny. Gdy liczby się nie zgadzają,
 * przerywa przed usunięciem kolumn (`aktualizuj` zrobił wcześniej kopię bazy).
 * `down`: przywraca kolumny i wpisuje do nich najnowszą NIEROZSTRZYGNIĘTĄ sprawę każdego zamówienia
 * (dawny schemat mieści jedną); pozostałe sprawy giną razem z tabelą — liczba w logu.
 * Klucz składany w SQL musi być taki sam jak `kluczSprawy` w `src/platnosci/doWyjasnienia.ts`.
 */
import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

/** Zamówienie ma dawny znacznik, gdy ma datę zgłoszenia albo powód. */
const MA_ZNACZNIK = sql`(\`platnosc_do_wyjasnienia_zgloszono_o\` IS NOT NULL OR \`platnosc_do_wyjasnienia_powod\` IS NOT NULL)`

async function liczba(db: MigrateUpArgs['db'], zapytanie: ReturnType<typeof sql>): Promise<number> {
  const wiersze = await db.all<{ n: number | string }>(zapytanie)
  return Number(wiersze[0]?.n ?? 0)
}

/** Każdy dawny znacznik staje się wpisem sprawy; rzuca, gdy któryś by zginął. */
async function przeniesZnaczniki(db: MigrateUpArgs['db']): Promise<number> {
  await db.run(sql`INSERT INTO \`sprawy_platnosci\` (\`zamowienie_id\`, \`powod\`, \`zgloszono_o\`, \`kwota_grosze\`, \`waluta\`, \`dostawca\`, \`id_platnosci\`, \`klucz\`, \`rozstrzygnieta\`, \`updated_at\`, \`created_at\`)
    SELECT \`id\`, \`platnosc_do_wyjasnienia_powod\`, \`platnosc_do_wyjasnienia_zgloszono_o\`, \`platnosc_do_wyjasnienia_kwota_grosze\`, \`platnosc_do_wyjasnienia_waluta\`, \`platnosc_do_wyjasnienia_dostawca\`, \`platnosc_do_wyjasnienia_id_platnosci\`,
      \`id\` || '|' || COALESCE(\`platnosc_do_wyjasnienia_powod\`, '') || '|' || COALESCE(\`platnosc_do_wyjasnienia_id_platnosci\`, '') || '|' || COALESCE(CAST(\`platnosc_do_wyjasnienia_kwota_grosze\` AS TEXT), ''),
      false,
      COALESCE(\`platnosc_do_wyjasnienia_zgloszono_o\`, \`updated_at\`),
      COALESCE(\`platnosc_do_wyjasnienia_zgloszono_o\`, \`updated_at\`)
    FROM \`orders\` WHERE ${MA_ZNACZNIK};`)
  const znaczniki = await liczba(
    db,
    sql`SELECT count(*) AS n FROM \`orders\` WHERE ${MA_ZNACZNIK};`,
  )
  const sprawy = await liczba(db, sql`SELECT count(*) AS n FROM \`sprawy_platnosci\`;`)
  if (sprawy !== znaczniki) {
    throw new Error(
      `Przeniesienie spraw płatności: ${znaczniki} znaczników w zamówieniach, ${sprawy} wpisów spraw — przerywam przed usunięciem starych kolumn.`,
    )
  }
  return sprawy
}

/** Tabele, do których odnosi się `payload_locked_documents_rels`, w kolejności kolumn Payload. */
const BLOKOWANE = [
  'orders',
  'sprawy_platnosci',
  'users',
  'opinie',
  'products',
  'categories',
  'variant_options',
  'variant_types',
  'modele3d',
  'media',
  'pytania',
  'dostawy',
  'transactions',
  'addresses',
  'zapytania_o_druk',
  'variants',
  'carts',
] as const

/**
 * Przebudowa `payload_locked_documents_rels` z kolumną `sprawy_platnosci_id` (albo bez niej).
 * `ALTER TABLE … ADD … REFERENCES` od drizzle-kit nie daje `ON DELETE cascade`, więc schemat
 * różniłby się od kodu. Nowa tabela powstaje od razu pod właściwą nazwą (stara idzie na bok),
 * żeby jej zapis w `sqlite_master` był taki sam jak w bazie utworzonej od zera.
 */
async function przebudujBlokady(db: MigrateUpArgs['db'], zeSprawami: boolean): Promise<void> {
  const tabele = BLOKOWANE.filter((t) => zeSprawami || t !== 'sprawy_platnosci')
  const kolumny = ['id', 'order', 'parent_id', 'path', ...tabele.map((t) => `${t}_id`)]
  const definicje = [
    '`id` integer PRIMARY KEY NOT NULL',
    '`order` integer',
    '`parent_id` integer NOT NULL',
    '`path` text NOT NULL',
    ...tabele.map((t) => `\`${t}_id\` integer`),
    'FOREIGN KEY (`parent_id`) REFERENCES `payload_locked_documents`(`id`) ON UPDATE no action ON DELETE cascade',
    ...tabele.map(
      (t) =>
        `FOREIGN KEY (\`${t}_id\`) REFERENCES \`${t}\`(\`id\`) ON UPDATE no action ON DELETE cascade`,
    ),
  ]
  const lista = kolumny.map((k) => `"${k}"`).join(', ')
  // Kolumny `sprawy_platnosci_id` stara tabela przy `up` jeszcze nie ma: wstawiamy NULL.
  const zrodlo = kolumny.map((k) => (k === 'sprawy_platnosci_id' && zeSprawami ? 'NULL' : `"${k}"`))
  const polecenia = [
    'PRAGMA foreign_keys=OFF;',
    'ALTER TABLE `payload_locked_documents_rels` RENAME TO `__stare_payload_locked_documents_rels`;',
    `CREATE TABLE \`payload_locked_documents_rels\` (\n\t${definicje.join(',\n\t')}\n);`,
    `INSERT INTO \`payload_locked_documents_rels\` (${lista}) SELECT ${zrodlo.join(', ')} FROM \`__stare_payload_locked_documents_rels\`;`,
    'DROP TABLE `__stare_payload_locked_documents_rels`;',
    'PRAGMA foreign_keys=ON;',
    ...['order', 'parent_id', 'path', ...tabele.map((t) => `${t}_id`)].map(
      (k) =>
        `CREATE INDEX \`payload_locked_documents_rels_${k === 'parent_id' ? 'parent' : k}_idx\` ON \`payload_locked_documents_rels\` (\`${k}\`);`,
    ),
  ]
  for (const polecenie of polecenia) await db.run(sql.raw(polecenie))
}

export async function up({ db, payload }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE \`sprawy_platnosci\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`zamowienie_id\` integer NOT NULL,
  	\`powod\` text,
  	\`zgloszono_o\` text,
  	\`kwota_grosze\` numeric,
  	\`waluta\` text,
  	\`dostawca\` text,
  	\`id_platnosci\` text,
  	\`klucz\` text NOT NULL,
  	\`rozstrzygnieta\` integer DEFAULT false,
  	\`rozstrzygnieto_o\` text,
  	\`rozstrzygnal_id\` integer,
  	\`notatka\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`zamowienie_id\`) REFERENCES \`orders\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`rozstrzygnal_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(
    sql`CREATE INDEX \`sprawy_platnosci_zamowienie_idx\` ON \`sprawy_platnosci\` (\`zamowienie_id\`);`,
  )
  await db.run(
    sql`CREATE INDEX \`sprawy_platnosci_zgloszono_o_idx\` ON \`sprawy_platnosci\` (\`zgloszono_o\`);`,
  )
  await db.run(
    sql`CREATE UNIQUE INDEX \`sprawy_platnosci_klucz_idx\` ON \`sprawy_platnosci\` (\`klucz\`);`,
  )
  await db.run(
    sql`CREATE INDEX \`sprawy_platnosci_rozstrzygnieta_idx\` ON \`sprawy_platnosci\` (\`rozstrzygnieta\`);`,
  )
  await db.run(
    sql`CREATE INDEX \`sprawy_platnosci_rozstrzygnal_idx\` ON \`sprawy_platnosci\` (\`rozstrzygnal_id\`);`,
  )
  await db.run(
    sql`CREATE INDEX \`sprawy_platnosci_updated_at_idx\` ON \`sprawy_platnosci\` (\`updated_at\`);`,
  )
  await db.run(
    sql`CREATE INDEX \`sprawy_platnosci_created_at_idx\` ON \`sprawy_platnosci\` (\`created_at\`);`,
  )
  const przeniesione = await przeniesZnaczniki(db)
  payload.logger.info({
    msg: `Sprawy płatności: przeniesiono ${przeniesione} znaczników z zamówień.`,
  })
  await db.run(sql`DROP INDEX \`orders_platnosc_do_wyjasnienia_platnosc_do_wyjasnienia_z_idx\`;`)
  await db.run(sql`ALTER TABLE \`orders\` DROP COLUMN \`platnosc_do_wyjasnienia_powod\`;`)
  await db.run(sql`ALTER TABLE \`orders\` DROP COLUMN \`platnosc_do_wyjasnienia_zgloszono_o\`;`)
  await db.run(sql`ALTER TABLE \`orders\` DROP COLUMN \`platnosc_do_wyjasnienia_kwota_grosze\`;`)
  await db.run(sql`ALTER TABLE \`orders\` DROP COLUMN \`platnosc_do_wyjasnienia_waluta\`;`)
  await db.run(sql`ALTER TABLE \`orders\` DROP COLUMN \`platnosc_do_wyjasnienia_dostawca\`;`)
  await db.run(sql`ALTER TABLE \`orders\` DROP COLUMN \`platnosc_do_wyjasnienia_id_platnosci\`;`)
  await przebudujBlokady(db, true)
}

export async function down({ db, payload }: MigrateDownArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`orders\` ADD \`platnosc_do_wyjasnienia_powod\` text;`)
  await db.run(sql`ALTER TABLE \`orders\` ADD \`platnosc_do_wyjasnienia_zgloszono_o\` text;`)
  await db.run(sql`ALTER TABLE \`orders\` ADD \`platnosc_do_wyjasnienia_kwota_grosze\` numeric;`)
  await db.run(sql`ALTER TABLE \`orders\` ADD \`platnosc_do_wyjasnienia_waluta\` text;`)
  await db.run(sql`ALTER TABLE \`orders\` ADD \`platnosc_do_wyjasnienia_dostawca\` text;`)
  await db.run(sql`ALTER TABLE \`orders\` ADD \`platnosc_do_wyjasnienia_id_platnosci\` text;`)
  await db.run(
    sql`CREATE INDEX \`orders_platnosc_do_wyjasnienia_platnosc_do_wyjasnienia_z_idx\` ON \`orders\` (\`platnosc_do_wyjasnienia_zgloszono_o\`);`,
  )
  // Dawny schemat mieści jedną sprawę na zamówienie: wraca najnowsza nierozstrzygnięta.
  await db.run(sql`UPDATE \`orders\` SET
    (\`platnosc_do_wyjasnienia_powod\`, \`platnosc_do_wyjasnienia_zgloszono_o\`, \`platnosc_do_wyjasnienia_kwota_grosze\`, \`platnosc_do_wyjasnienia_waluta\`, \`platnosc_do_wyjasnienia_dostawca\`, \`platnosc_do_wyjasnienia_id_platnosci\`) =
    (SELECT \`powod\`, \`zgloszono_o\`, \`kwota_grosze\`, \`waluta\`, \`dostawca\`, \`id_platnosci\` FROM \`sprawy_platnosci\` s
      WHERE s.\`zamowienie_id\` = \`orders\`.\`id\` AND NOT COALESCE(s.\`rozstrzygnieta\`, false)
      ORDER BY s.\`zgloszono_o\` DESC, s.\`id\` DESC LIMIT 1)
    WHERE EXISTS (SELECT 1 FROM \`sprawy_platnosci\` s WHERE s.\`zamowienie_id\` = \`orders\`.\`id\` AND NOT COALESCE(s.\`rozstrzygnieta\`, false));`)
  const wszystkie = await liczba(db, sql`SELECT count(*) AS n FROM \`sprawy_platnosci\`;`)
  const wrocily = await liczba(db, sql`SELECT count(*) AS n FROM \`orders\` WHERE ${MA_ZNACZNIK};`)
  payload.logger.warn({
    msg: `Cofnięcie spraw płatności: do zamówień wróciło ${wrocily} z ${wszystkie} spraw (najnowsza nierozstrzygnięta na zamówienie); reszta zostaje tylko w kopii bazy sprzed cofnięcia.`,
  })
  // Blokady edycji spraw (chwilowe) znikają razem z kolekcją; tabelę zdejmujemy bez kluczy obcych.
  await db.run(
    sql`DELETE FROM \`payload_locked_documents_rels\` WHERE \`sprawy_platnosci_id\` IS NOT NULL;`,
  )
  await przebudujBlokady(db, false)
  await db.run(sql`DROP TABLE \`sprawy_platnosci\`;`)
}
