/**
 * Jednorazowe przejście `oczekuje-na-platnosc → oplacone` po potwierdzeniu od dostawcy.
 *
 * Jak to jest zapewnione: jedno zapytanie
 *   UPDATE orders SET status = 'oplacone', … WHERE id = ? AND status = 'oczekuje-na-platnosc' RETURNING id
 * Warunek siedzi w samej aktualizacji, a nie w osobnym odczycie przed zapisem (tak robi `payload.update`
 * z `where`: najpierw szuka, potem zapisuje — między tymi krokami jest okno na wyścig).
 * - SQLite wykonuje zapisy pojedynczo (blokada bazy), więc z dwóch równoległych webhooków tylko pierwszy
 *   dostaje wiersz z `RETURNING`; drugi widzi już `oplacone` i nie zmienia nic.
 * - Postgres: to samo zapytanie jest poprawne. Przy READ COMMITTED drugi UPDATE czeka na blokadę wiersza,
 *   po zatwierdzeniu pierwszego ponownie sprawdza WHERE i nie trafia w nic. Trzeba tylko zmienić import
 *   (`@payloadcms/db-postgres/drizzle`) i typ adaptera; `SELECT … FOR UPDATE` nie jest potrzebny.
 *
 * Skutki uboczne (szczegóły płatności, transakcja „succeeded”, e-mail) wykonuje wywołanie, które
 * dostało wiersz; błąd jednego skutku nie przerywa pozostałych. Na końcu zapisuje się znacznik
 * `skutkiOplaceniaO`. Gdy go brak (błąd albo proces padł między krokami), webhook odpowiada 500,
 * a powtórka dostawcy trafia w „opłacone” bez znacznika i dokańcza zaległe skutki — każdy krok jest
 * powtarzalny, a e-mail wychodzi najwyżej raz (`src/lib/zamowienie/poOplaceniu.ts`).
 */
import { and, eq, isNull } from '@payloadcms/db-sqlite/drizzle'
import type { SQLiteAdapter } from '@payloadcms/db-sqlite'
import type { Payload } from 'payload'

import {
  KONTEKST_WPIS_HISTORII,
  KONTEKST_ZMIANA_SYSTEMOWA,
} from '@/collections/Zamowienia/historia'
import { poOplaceniu } from '@/lib/zamowienie/poOplaceniu'
import type { IdDostawcy } from '@/lib/zamowienie/statusy'
import type { IdDokumentu } from '@/lib/zamowienie/typy'

export type WynikPrzejscia = 'przeszlo' | 'juz-oplacone' | 'niedozwolone' | 'brak-zamowienia'

/**
 * `dodatkoweKolumny` — inne kolumny zapisywane tym samym UPDATE (klucze kolumn drizzle, np.
 * `wplataDoWyjasnienia_otrzymanoO`), żeby szły razem ze zmianą stanu albo wcale. Nieznana kolumna
 * to błąd programisty — rzuca, zanim cokolwiek zapisze.
 */
export async function warunkowaZmianaStatusu(
  payload: Payload,
  zamowienieId: IdDokumentu,
  z: string,
  na: string,
  dodatkoweKolumny: Readonly<Record<string, string | number | null>> = {},
): Promise<boolean> {
  const adapter = payload.db as unknown as SQLiteAdapter
  const tabela = adapter.tables.orders
  if (!tabela) throw new Error('Brak tabeli orders w adapterze bazy')
  const nieznane = Object.keys(dodatkoweKolumny).filter((k) => !(k in tabela))
  if (nieznane.length > 0) throw new Error(`Brak kolumn w tabeli orders: ${nieznane.join(', ')}`)
  const zmienione = await adapter.drizzle
    .update(tabela)
    .set({ ...dodatkoweKolumny, status: na, updatedAt: new Date().toISOString() })
    .where(and(eq(tabela.id, zamowienieId), eq(tabela.status, z)))
    .returning({ id: tabela.id })
  return zmienione.length === 1
}

interface PotwierdzenieDostawcy {
  zamowienieId: IdDokumentu
  dostawca: IdDostawcy
  idPlatnosci: string
}

/**
 * Zajmuje datę potwierdzenia jednym warunkowym UPDATE (`WHERE platnosc_potwierdzono_o IS NULL`):
 * szczegóły i wpis historii zapisuje tylko jedno z równoległych wywołań (pierwsze albo powtórka).
 */
async function zajmijPotwierdzenie(
  payload: Payload,
  zamowienieId: IdDokumentu,
  kiedy: string | null,
): Promise<boolean> {
  const adapter = payload.db as unknown as SQLiteAdapter
  const tabela = adapter.tables.orders
  if (!tabela) throw new Error('Brak tabeli orders w adapterze bazy')
  const warunek =
    kiedy === null
      ? eq(tabela.id, zamowienieId)
      : and(eq(tabela.id, zamowienieId), isNull(tabela.platnosc_potwierdzonoO))
  const zmienione = await adapter.drizzle
    .update(tabela)
    .set({ platnosc_potwierdzonoO: kiedy })
    .where(warunek)
    .returning({ id: tabela.id })
  return zmienione.length === 1
}

/**
 * Szczegóły płatności i wpis historii przejścia. `true` także wtedy, gdy zapisało je już inne
 * wywołanie; `false`, gdy zapis się nie udał (data potwierdzenia wraca wtedy do pustej).
 */
async function zapiszSzczegolyPlatnosci(
  payload: Payload,
  { zamowienieId, dostawca, idPlatnosci }: PotwierdzenieDostawcy,
): Promise<boolean> {
  const kiedy = new Date().toISOString()
  try {
    if (!(await zajmijPotwierdzenie(payload, zamowienieId, kiedy))) return true
    await payload.update({
      collection: 'orders',
      id: zamowienieId,
      data: {
        platnosc: {
          dostawca,
          idPlatnosci,
          potwierdzonoO: kiedy,
          sposobPotwierdzenia: 'webhook',
        },
      },
      overrideAccess: true,
      depth: 0,
      context: {
        [KONTEKST_ZMIANA_SYSTEMOWA]: true,
        [KONTEKST_WPIS_HISTORII]: {
          z: 'oczekuje-na-platnosc',
          na: 'oplacone',
          kto: `dostawca płatności (${dostawca})`,
          zrodlo: 'dostawca',
        },
      },
    })
    return true
  } catch (e) {
    // Status już jest „opłacone”; brak znacznika skutków sprawi, że powtórka webhooka to dokończy.
    payload.logger.error({
      err: e,
      msg: `Zamówienie ${String(zamowienieId)}: opłacone, ale nie zapisano szczegółów płatności ${idPlatnosci}.`,
    })
    await zajmijPotwierdzenie(payload, zamowienieId, null).catch((blad: unknown) => {
      payload.logger.error({
        err: blad,
        msg: `Zamówienie ${String(zamowienieId)}: nie zwolniono daty potwierdzenia.`,
      })
    })
    return false
  }
}

/**
 * Skutki opłacenia: szczegóły płatności (gdy ich brak), transakcje, e-mail. `true`, gdy nie ma już
 * nic do dokończenia albo kończy je właśnie inne wywołanie.
 */
async function wykonajSkutki(
  payload: Payload,
  potwierdzenie: PotwierdzenieDostawcy,
): Promise<boolean> {
  const szczegoly = await zapiszSzczegolyPlatnosci(payload, potwierdzenie)
  const wynik = await poOplaceniu(payload, potwierdzenie.zamowienieId, {
    idPlatnosci: potwierdzenie.idPlatnosci,
    poprzednieNieudane: !szczegoly,
  })
  return wynik !== 'blad'
}

/**
 * Wynik przejścia (poza `przeszlo`):
 * - `juz-oplacone` — powtórka; skutki są wykonane albo właśnie zostały dokończone;
 * - `skutki-zalegle` — stan jest „opłacone”, ale któryś skutek się nie udał; webhook odpowiada 500,
 *   a powtórka dostawcy je dokończy;
 * - `wyscig` — warunkowy UPDATE nie trafił, choć zamówienie nadal czeka na płatność (rzadki wyścig);
 *   webhook odpowiada 500, żeby dostawca ponowił;
 * - `niedozwolone` — zamówienie anulowane (wpłata do wyjaśnienia).
 */
export type WynikOplacenia = WynikPrzejscia | 'skutki-zalegle' | 'wyscig'

export async function oznaczOplaconePrzezDostawce(
  payload: Payload,
  argumenty: PotwierdzenieDostawcy,
): Promise<WynikOplacenia> {
  const { zamowienieId } = argumenty
  const przeszlo = await warunkowaZmianaStatusu(
    payload,
    zamowienieId,
    'oczekuje-na-platnosc',
    'oplacone',
  )

  if (!przeszlo) {
    const obecne = await payload.findByID({
      collection: 'orders',
      id: zamowienieId,
      depth: 0,
      overrideAccess: true,
      disableErrors: true,
      select: { status: true, skutkiOplaceniaO: true },
    })
    if (!obecne) return 'brak-zamowienia'
    if (obecne.status === 'oczekuje-na-platnosc') return 'wyscig'
    if (obecne.status === 'anulowane') return 'niedozwolone'
    // Opłacone wcześniej, ale skutki niedokończone (błąd albo awaria procesu w połowie): dokończ.
    if (obecne.status === 'oplacone' && !obecne.skutkiOplaceniaO) {
      return (await wykonajSkutki(payload, argumenty)) ? 'juz-oplacone' : 'skutki-zalegle'
    }
    return 'juz-oplacone'
  }

  return (await wykonajSkutki(payload, argumenty)) ? 'przeszlo' : 'skutki-zalegle'
}
