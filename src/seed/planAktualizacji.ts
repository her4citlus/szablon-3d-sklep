/**
 * Czyste funkcje dla `pnpm aktualizuj` (src/seed/schemat.ts): jaka to baza, które tabele w bazie są
 * pozostałością po usuniętych częściach sklepu, gdzie zapisać kopię bazy i archiwum starych tabel.
 * Bez dostępu do bazy, więc da się je sprawdzić testami jednostkowymi.
 */
import path from 'node:path'

export interface TabelaBazy {
  nazwa: string
  wiersze: number
}

export interface PlanStarychTabel {
  /** Stare tabele bez danych: można je usunąć bez straty. */
  puste: string[]
  /** Stare tabele z danymi: usuwane tylko po przeniesieniu do pliku archiwum. */
  zDanymi: TabelaBazy[]
}

/** Tabele wewnętrzne SQLite i narzędzia schematu: nigdy ich nie ruszamy. */
const czyTabelaWewnetrzna = (nazwa: string): boolean =>
  nazwa.startsWith('sqlite_') || nazwa.startsWith('__drizzle') || nazwa.startsWith('_cf_')

/**
 * Dzieli tabele z bazy, których nie ma w obecnym schemacie kodu, na puste i z danymi.
 * Tabele ze schematu i tabele wewnętrzne SQLite pomija.
 */
export function planStarychTabel(
  tabeleBazy: readonly TabelaBazy[],
  tabeleSchematu: Iterable<string>,
): PlanStarychTabel {
  const wSchemacie = new Set(tabeleSchematu)
  const stare = tabeleBazy
    .filter((t) => !wSchemacie.has(t.nazwa) && !czyTabelaWewnetrzna(t.nazwa))
    .sort((a, b) => (a.nazwa < b.nazwa ? -1 : a.nazwa > b.nazwa ? 1 : 0))
  return {
    puste: stare.filter((t) => t.wiersze === 0).map((t) => t.nazwa),
    zDanymi: stare.filter((t) => t.wiersze > 0),
  }
}

/**
 * Jaka to baza dla `pnpm aktualizuj`:
 * - `pusta` — bez tabel (nowa instalacja): wystarczą migracje;
 * - `migracje` — ma co najmniej jedną wykonaną migrację (`payload_migrations`, `batch > 0`);
 * - `push` — ma tabele, ale żadnej wykonanej migracji: powstała w trybie „push” Payload, zanim sklep
 *   przeszedł na migracje. Takiej bazy nie wolno potraktować jak pustej (migracja bazowa tworzy
 *   tabele, które już są), trzeba ją przyjąć.
 */
export function rodzajBazy(
  tabele: readonly TabelaBazy[],
  migracje: readonly { batch: number }[],
): 'pusta' | 'migracje' | 'push' {
  if (migracje.some((m) => Number(m.batch) > 0)) return 'migracje'
  return tabele.some((t) => !czyTabelaWewnetrzna(t.nazwa)) ? 'push' : 'pusta'
}

/**
 * Polecenia dopasowania schematu z drizzle-kit, poprawione tak, żeby nie wywracały się na
 * powtórzonym indeksie: przy przebudowie tabeli drizzle-kit potrafi wypisać to samo
 * `CREATE INDEX` dwa razy („index … already exists”). `IF NOT EXISTS` pomija tylko powtórkę:
 * indeks przebudowanej tabeli znika razem ze starą tabelą, więc pierwszy `CREATE` i tak go tworzy.
 */
export function poleceniaBezPowtorzonychIndeksow(polecenia: readonly string[]): string[] {
  return polecenia.map((p) =>
    p.replace(/^(\s*CREATE\s+(?:UNIQUE\s+)?INDEX)\s+(?!IF\s+NOT\s+EXISTS)/i, '$1 IF NOT EXISTS '),
  )
}

/** Nazwa tabeli lub pliku w cudzysłowie dla SQLite (cudzysłów w środku podwojony). */
export const cytujSql = (nazwa: string): string => `"${nazwa.replaceAll('"', '""')}"`

/** Tekst w apostrofach dla SQLite (np. ścieżka pliku w ATTACH i VACUUM INTO). */
export const tekstSql = (tekst: string): string => `'${tekst.replaceAll("'", "''")}'`

/**
 * Ścieżka pliku bazy z adresu `DATABASE_URL` (`file:./dane/sklep.db`, `file:C:/…`, `file:///…`).
 * Zwraca `null` dla bazy poza plikiem lokalnym (np. libsql://, :memory:).
 */
export function sciezkaPlikuBazy(url: string, katalogRoboczy: string): string | null {
  if (!url.startsWith('file:')) return null
  let sciezka = url.slice('file:'.length)
  if (sciezka.startsWith('///')) sciezka = sciezka.slice(2)
  if (/^\/[A-Za-z]:[\\/]/.test(sciezka)) sciezka = sciezka.slice(1)
  sciezka = sciezka.split('?')[0] ?? ''
  if (!sciezka || sciezka === ':memory:') return null
  return path.resolve(katalogRoboczy, sciezka)
}

/** Znacznik czasu do nazw plików, np. `20261214-154501`. */
export function znacznikCzasu(data: Date): string {
  const dwie = (n: number) => String(n).padStart(2, '0')
  return (
    `${data.getFullYear()}${dwie(data.getMonth() + 1)}${dwie(data.getDate())}-` +
    `${dwie(data.getHours())}${dwie(data.getMinutes())}${dwie(data.getSeconds())}`
  )
}

/** Plik obok bazy, np. `dane/sklep-przed-aktualizacja-20261214-154501.db`. */
export function plikObokBazy(sciezkaBazy: string, dopisek: string, data: Date): string {
  const { dir, name } = path.parse(sciezkaBazy)
  return path.join(dir, `${name}-${dopisek}-${znacznikCzasu(data)}.db`)
}
