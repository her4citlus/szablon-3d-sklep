/**
 * Schemat migracji bazowej jako tabele drizzle — z jej zapisu `<migracja>.json` (snapshot drizzle-kit).
 *
 * Po co: `pnpm aktualizuj` przyjmuje bazę z trybu „push” (sprzed migracji), dopasowując ją do schematu
 * migracji BAZOWEJ, a dopiero potem wykonuje kolejne migracje (które mogą przenosić dane, np. sprawy
 * płatności). drizzle-kit porównuje bazę tylko z tabelami drizzle, nie z plikiem JSON — dlatego
 * odtwarzamy z JSON-a tabele drizzle. Wierność odtworzenia sprawdza `czyWiernyZapis`: snapshot
 * zrobiony z odtworzonych tabel ma dawać zero różnic względem pliku.
 */
import { sql } from '@payloadcms/db-sqlite/drizzle'
import {
  foreignKey,
  index,
  integer,
  numeric,
  real,
  sqliteTable,
  text,
  uniqueIndex,
  type SQLiteTableWithColumns,
} from '@payloadcms/db-sqlite/drizzle/sqlite-core'

interface KolumnaZapisu {
  name: string
  type: string
  primaryKey: boolean
  notNull: boolean
  autoincrement?: boolean
  default?: string | number | boolean
}

interface IndeksZapisu {
  name: string
  columns: string[]
  isUnique: boolean
}

interface KluczObcyZapisu {
  name: string
  tableTo: string
  columnsFrom: string[]
  columnsTo: string[]
  onDelete?: string
  onUpdate?: string
}

interface TabelaZapisu {
  name: string
  columns: Record<string, KolumnaZapisu>
  indexes: Record<string, IndeksZapisu>
  foreignKeys: Record<string, KluczObcyZapisu>
  compositePrimaryKeys?: Record<string, unknown>
  uniqueConstraints?: Record<string, unknown>
  checkConstraints?: Record<string, unknown>
}

export interface ZapisSchematu {
  version: string
  dialect: string
  tables: Record<string, TabelaZapisu>
}

type Tabela = SQLiteTableWithColumns<never>
type Akcja = 'cascade' | 'restrict' | 'no action' | 'set null' | 'set default'

/** Domyślna wartość z zapisu: `'tekst'` (cytowany SQL), liczba, prawda/fałsz albo wyrażenie `(...)`. */
function zDomyslna<T extends { default: (wartosc: never) => T }>(kolumna: T, wartosc: unknown): T {
  if (wartosc === undefined) return kolumna
  const ustaw = kolumna.default as (w: unknown) => T
  if (typeof wartosc === 'string' && /^'.*'$/s.test(wartosc)) {
    return ustaw.call(kolumna, wartosc.slice(1, -1).replace(/''/g, "'"))
  }
  if (typeof wartosc === 'string') return ustaw.call(kolumna, sql.raw(wartosc))
  return ustaw.call(kolumna, wartosc)
}

function kolumna(opis: KolumnaZapisu) {
  const czyLogiczna = typeof opis.default === 'boolean'
  const baza =
    opis.type === 'integer'
      ? integer(opis.name, czyLogiczna ? { mode: 'boolean' } : undefined)
      : opis.type === 'numeric'
        ? numeric(opis.name)
        : opis.type === 'real'
          ? real(opis.name)
          : opis.type === 'text'
            ? text(opis.name)
            : null
  if (!baza) throw new Error(`Nieznany typ kolumny w zapisie migracji: ${opis.name} ${opis.type}`)
  const zKluczem = opis.primaryKey
    ? baza.primaryKey(opis.autoincrement ? { autoIncrement: true } : undefined)
    : baza
  const wymagana = opis.notNull && !opis.primaryKey ? zKluczem.notNull() : zKluczem
  return zDomyslna(wymagana as never, opis.default)
}

function tabela(opis: TabelaZapisu, tabele: Map<string, Tabela>): Tabela {
  const nieobslugiwane = [opis.compositePrimaryKeys, opis.uniqueConstraints, opis.checkConstraints]
  if (nieobslugiwane.some((o) => o && Object.keys(o).length > 0)) {
    throw new Error(`Tabela ${opis.name} ma ograniczenia, których odtworzenie nie obsługuje.`)
  }
  const kolumny = Object.fromEntries(
    Object.values(opis.columns).map((k) => [k.name, kolumna(k)] as const),
  )
  return sqliteTable(opis.name, kolumny, (t) => {
    const kol = (nazwa: string) => (t as Record<string, never>)[nazwa]
    return [
      ...Object.values(opis.indexes).map((i) =>
        (i.isUnique ? uniqueIndex(i.name) : index(i.name)).on(
          ...(i.columns.map(kol) as [never, ...never[]]),
        ),
      ),
      ...Object.values(opis.foreignKeys).map((f) =>
        foreignKey({
          name: f.name,
          columns: f.columnsFrom.map(kol) as [never, ...never[]],
          // Tabela docelowa może powstać później — drizzle czyta ją dopiero przy porównaniu.
          foreignColumns: f.columnsTo.map(
            (c) => (tabele.get(f.tableTo) as unknown as Record<string, never>)[c],
          ) as [never, ...never[]],
        })
          .onDelete((f.onDelete ?? 'no action') as Akcja)
          .onUpdate((f.onUpdate ?? 'no action') as Akcja),
      ),
    ]
  }) as unknown as Tabela
}

/** Tabele drizzle odtworzone z zapisu migracji (klucz: nazwa tabeli). */
export function tabeleZZapisu(zapis: ZapisSchematu): Record<string, Tabela> {
  if (zapis.dialect !== 'sqlite')
    throw new Error(`Zapis migracji nie jest dla SQLite: ${zapis.dialect}`)
  const tabele = new Map<string, Tabela>()
  for (const opis of Object.values(zapis.tables)) tabele.set(opis.name, tabela(opis, tabele))
  return Object.fromEntries(tabele)
}

interface ZestawDrizzleKit {
  generateDrizzleJson: (schemat: Record<string, unknown>) => unknown
  generateMigration: (poprzedni: unknown, obecny: unknown) => Promise<string[]>
}

/** Czy tabele odtworzone z zapisu dają ten sam schemat co zapis (zero poleceń różnicy w obie strony). */
export async function czyWiernyZapis(
  kit: ZestawDrizzleKit,
  zapis: ZapisSchematu,
  tabele: Record<string, Tabela>,
): Promise<boolean> {
  // W Payload `generateDrizzleJson` bywa asynchroniczne (zwraca obietnicę) — `await` działa w obu razach.
  const odtworzony = await kit.generateDrizzleJson(tabele)
  const tam = await kit.generateMigration(zapis, odtworzony)
  const zPowrotem = await kit.generateMigration(odtworzony, zapis)
  return tam.length === 0 && zPowrotem.length === 0
}
