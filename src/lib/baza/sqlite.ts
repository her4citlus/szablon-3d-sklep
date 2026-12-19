/**
 * Baza SQLite sklepu: adapter Payload z trybem WAL i czekaniem na blokadę.
 *
 * - `wal`: zapisy nie blokują odczytów, a kopia zapasowa (`VACUUM INTO` w `pnpm backup` i w panelu)
 *   nie blokuje zamówień ani webhooków. Obok bazy pojawiają się pliki `-wal` i `-shm` — są częścią
 *   bazy, dopóki sklep działa (przy zamknięciu SQLite wpisuje je do pliku `.db` i usuwa).
 * - `busyTimeout`: gdy baza jest chwilowo zajęta (inny zapis, porządki, kopia), połączenie czeka do
 *   5 s, zamiast od razu zwrócić „SQLITE_BUSY” klientowi albo dostawcy płatności.
 *
 * Pułapka @libsql/client 0.14 (sprawdzone na tej wersji): każda transakcja zabiera bieżące połączenie
 * i przy następnym zapytaniu klient otwiera NOWE — bez `PRAGMA busy_timeout`, które Payload ustawia
 * tylko raz przy połączeniu. Bez poprawki czekanie działałoby tylko do pierwszego zapisu. Dlatego po
 * każdym rozpoczęciu transakcji ustawiamy pragmy połączenia od razu na następnym połączeniu.
 * Tryb WAL jest zapisany w pliku bazy, więc obejmuje wszystkie połączenia (także narzędzia).
 */
import { sqliteAdapter, type SQLiteAdapter, type SQLiteAdapterArgs } from '@payloadcms/db-sqlite'
import type { DatabaseAdapterObj, Payload } from 'payload'

/** Jak długo połączenie czeka na zwolnienie blokady zapisu, zanim zgłosi błąd. */
export const CZEKANIE_NA_BLOKADE_MS = 5000

/** Ustawienia połączenia, które SQLite trzyma per połączenie (nie w pliku bazy). */
const synchronizacja = 'FULL'
const pragmyPolaczenia = (czekanieMs: number): string[] => [
  `PRAGMA busy_timeout = ${czekanieMs}`,
  `PRAGMA synchronous = ${synchronizacja}`,
]

type Klient = SQLiteAdapter['client']

const poprawieni = new WeakSet<Klient>()

/**
 * Ustawia pragmy na bieżącym połączeniu, a po każdym `client.transaction()` od razu otwiera następne
 * połączenie i ustawia je także na nim (patrz opis pliku). Drugie wywołanie dla tego samego klienta
 * tylko ponawia pragmy na bieżącym połączeniu.
 */
export async function utrwalPragmyPolaczenia(
  klient: Klient,
  czekanieMs = CZEKANIE_NA_BLOKADE_MS,
): Promise<void> {
  const pragmy = pragmyPolaczenia(czekanieMs)
  const ustaw = async (): Promise<void> => {
    for (const pragma of pragmy) await klient.execute(pragma)
  }
  if (!poprawieni.has(klient)) {
    poprawieni.add(klient)
    const rozpocznij = klient.transaction.bind(klient)
    klient.transaction = (async (...argumenty: Parameters<Klient['transaction']>) => {
      const transakcja = await rozpocznij(...argumenty)
      await ustaw()
      return transakcja
    }) as Klient['transaction']
  }
  // Połączenie mogło się już zmienić w trakcie łączenia (Payload robi transakcje przy dopasowaniu schematu).
  await ustaw()
}

const toPlik = (url: string): boolean => url.startsWith('file:')

/**
 * `sqliteAdapter` z Payload z WAL, `busyTimeout` i utrwalaniem pragm na kolejnych połączeniach.
 * Dla bazy spoza pliku (libsql://, http) zostawia ustawienia Payload bez zmian.
 */
export function adapterBazySqlite(
  url: string,
  dodatkowe: Omit<SQLiteAdapterArgs, 'client'> = {},
): DatabaseAdapterObj<SQLiteAdapter> {
  const plik = toPlik(url)
  const bazowy = sqliteAdapter({
    ...dodatkowe,
    client: { url },
    ...(plik ? { wal: { synchronous: synchronizacja }, busyTimeout: CZEKANIE_NA_BLOKADE_MS } : {}),
  })
  if (!plik) return bazowy
  return {
    ...bazowy,
    init: (argumenty) => {
      const adapter = bazowy.init(argumenty)
      const polacz = adapter.connect
      if (polacz) {
        adapter.connect = async function polaczZPragmami(this: SQLiteAdapter, opcje) {
          await polacz.call(this, opcje)
          if (this.client) await utrwalPragmyPolaczenia(this.client)
        }
      }
      return adapter
    },
  }
}

/**
 * Adapter bazy jako `SQLiteAdapter` — jedyne miejsce z tym rzutowaniem. Sklep działa tylko na SQLite
 * (`adapterBazySqlite` w `payload.config.ts`); zapytania drizzle z warunkiem w UPDATE z niego korzystają.
 */
export function adapterSqlite(payload: Payload): SQLiteAdapter {
  return payload.db as unknown as SQLiteAdapter
}
