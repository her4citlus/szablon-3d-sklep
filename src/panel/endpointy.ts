/**
 * Endpointy panelu sprzedawcy. Wszystkie tylko dla administratora (`./dostep.ts`):
 * - `POST /api/panel/zamowienia/:id/przejscie` — zmiana stanu zamówienia przyciskiem;
 * - `GET  /api/panel/zamowienia/eksport` — plik CSV z zamówieniami (zakres dat, stan).
 */
import type { Endpoint, PayloadRequest, Where } from 'payload'

import { odmiana } from '@/lib/sklep/tekst'
import { STATUSY_ZAMOWIENIA, czyStatusZamowienia } from '@/lib/zamowienie/statusy'
import type { Order } from '@/payload-types'
import { BEZ_CACHE, bladPanelu, odpowiedzPanelu, wymagajAdministratora } from './dostep'
import { poczatekDniaSklepu, zamowieniaDoCsv } from './eksport/csv'
import { obsluzProbeDiscord } from './powiadomienia'
import { endpointKopii } from './kopia/kopiaBazy'
import { wykonajPrzejscie } from './zamowienie/przejscie'

const MAKS_ROZMIAR_ZADANIA = 4 * 1024
/** Górna granica wierszy jednego pliku; większy zakres trzeba podzielić datami. */
export const MAKS_WIERSZY_EKSPORTU = 20_000
const STRONA_EKSPORTU = 500
const WZOR_DATY = /^\d{4}-\d{2}-\d{2}$/
const WZOR_ID = /^[A-Za-z0-9-]{1,64}$/
const WZOR_ID_LICZBOWEGO = /^\d{1,15}$/

async function trescJson(req: PayloadRequest): Promise<Record<string, unknown> | null> {
  try {
    const surowe = req.text ? await req.text() : ''
    if (Buffer.byteLength(surowe, 'utf8') > MAKS_ROZMIAR_ZADANIA) return null
    const dane: unknown = surowe ? JSON.parse(surowe) : {}
    return dane && typeof dane === 'object' && !Array.isArray(dane)
      ? (dane as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

export async function obsluzPrzejscie(req: PayloadRequest): Promise<Response> {
  const administrator = wymagajAdministratora(req)
  if (administrator instanceof Response) return administrator

  const id = String(req.routeParams?.id ?? '')
  // Baza z numerami zamówień (SQLite, Postgres) nie zna identyfikatora „abc” — to 404, nie błąd.
  const wzorId = req.payload.db.defaultIDType === 'number' ? WZOR_ID_LICZBOWEGO : WZOR_ID
  if (!wzorId.test(id)) return bladPanelu(404, 'Nie ma takiego zamówienia.')
  const dane = await trescJson(req)
  if (!dane) return bladPanelu(400, 'Nieprawidłowe dane. Odśwież stronę i spróbuj ponownie.')

  try {
    const wynik = await wykonajPrzejscie(req.payload, {
      zamowienieId: id,
      na: dane.na,
      administrator,
      przesylka: { przewoznik: dane.przewoznik, numer: dane.numerPrzesylki },
    })
    return wynik.ok
      ? odpowiedzPanelu({ zamowienie: wynik.zamowienie })
      : bladPanelu(wynik.status, wynik.komunikat)
  } catch (blad) {
    req.payload.logger.error({ err: blad, msg: `Panel: błąd zmiany stanu zamówienia ${id}.` })
    return bladPanelu(500, 'Nie udało się zmienić stanu zamówienia. Spróbuj ponownie za chwilę.')
  }
}

/** Dzień „RRRR-MM-DD” jako chwila w czasie serwera; `koniec` daje ostatnią milisekundę dnia. */
/** Następny dzień kalendarzowy: „2026-12-31” → „2027-01-01”. */
function nastepnyDzien(dzien: string): string {
  const [rok, miesiac, dzienMiesiaca] = dzien.split('-').map(Number)
  return new Date(Date.UTC(rok ?? 0, (miesiac ?? 1) - 1, (dzienMiesiaca ?? 1) + 1))
    .toISOString()
    .slice(0, 10)
}

/** Początek dnia albo jego ostatnia milisekunda — w czasie polskim, niezależnie od strefy serwera. */
function granicaDnia(dzien: string, koniec: boolean): Date | null {
  const poczatek = poczatekDniaSklepu(dzien)
  if (!poczatek || !koniec) return poczatek
  // Koniec dnia = początek następnego minus 1 ms (doba ze zmianą czasu ma 23 albo 25 godzin).
  const poczatekNastepnego = poczatekDniaSklepu(nastepnyDzien(dzien))
  return poczatekNastepnego ? new Date(poczatekNastepnego.getTime() - 1) : null
}

export interface FiltrEksportu {
  od?: string | null
  do?: string | null
  status?: string | null
}

/** Warunek zapytania dla eksportu albo komunikat błędu, gdy filtr jest nieprawidłowy. */
export function warunekEksportu(
  filtr: FiltrEksportu,
): { ok: true; warunek: Where } | { ok: false; blad: string } {
  const warunki: Where[] = []
  for (const [nazwa, wartosc, koniec] of [
    ['od', filtr.od, false],
    ['do', filtr.do, true],
  ] as const) {
    if (!wartosc) continue
    const granica = WZOR_DATY.test(wartosc) ? granicaDnia(wartosc, koniec) : null
    if (!granica) return { ok: false, blad: `Data „${nazwa}” ma mieć postać RRRR-MM-DD.` }
    warunki.push({
      createdAt: koniec
        ? { less_than_equal: granica.toISOString() }
        : { greater_than_equal: granica.toISOString() },
    })
  }
  if (filtr.od && filtr.do && filtr.od > filtr.do) {
    return { ok: false, blad: 'Data „od” jest późniejsza niż data „do”.' }
  }
  if (filtr.status) {
    if (!czyStatusZamowienia(filtr.status)) {
      return { ok: false, blad: `Nieznany stan. Dozwolone: ${STATUSY_ZAMOWIENIA.join(', ')}.` }
    }
    warunki.push({ status: { equals: filtr.status } })
  }
  return { ok: true, warunek: warunki.length ? { and: warunki } : {} }
}

export async function obsluzEksport(req: PayloadRequest): Promise<Response> {
  const administrator = wymagajAdministratora(req)
  if (administrator instanceof Response) return administrator

  const parametry = new URL(req.url ?? '', 'http://localhost').searchParams
  const filtr: FiltrEksportu = {
    od: parametry.get('od'),
    do: parametry.get('do'),
    status: parametry.get('status'),
  }
  const sprawdzony = warunekEksportu(filtr)
  if (!sprawdzony.ok) return bladPanelu(400, sprawdzony.blad)

  try {
    const { totalDocs } = await req.payload.count({
      collection: 'orders',
      where: sprawdzony.warunek,
      overrideAccess: true,
    })
    // Obcięty plik wyglądałby na kompletny (np. do księgowości), więc zamiast tego prosimy o podział.
    if (totalDocs > MAKS_WIERSZY_EKSPORTU) {
      return bladPanelu(
        400,
        `Ten zakres obejmuje ${totalDocs} ${odmiana(totalDocs, 'zamówienie', 'zamówienia', 'zamówień')}, a jeden plik mieści najwyżej ${MAKS_WIERSZY_EKSPORTU}. Zawęź zakres dat albo wybierz stan i pobierz kilka plików.`,
      )
    }
    const zamowienia: Order[] = []
    for (let strona = 1; zamowienia.length < MAKS_WIERSZY_EKSPORTU; strona++) {
      const wynik = await req.payload.find({
        collection: 'orders',
        where: sprawdzony.warunek,
        // Drugi klucz daje stałą kolejność przy tej samej dacie — bez niego strony mogłyby się zazębiać.
        sort: ['createdAt', 'id'],
        depth: 0,
        limit: STRONA_EKSPORTU,
        page: strona,
        overrideAccess: true,
      })
      zamowienia.push(...wynik.docs)
      if (!wynik.hasNextPage) break
    }
    const zakres = [filtr.od, filtr.do].filter(Boolean).join('_') || 'wszystkie'
    return new Response(zamowieniaDoCsv(zamowienia.slice(0, MAKS_WIERSZY_EKSPORTU)), {
      status: 200,
      headers: {
        ...BEZ_CACHE,
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="zamowienia_${zakres}.csv"`,
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (blad) {
    req.payload.logger.error({ err: blad, msg: 'Panel: błąd eksportu zamówień do CSV.' })
    return bladPanelu(500, 'Nie udało się przygotować pliku. Spróbuj ponownie za chwilę.')
  }
}

export const endpointyPanelu: Endpoint[] = [
  { path: '/panel/zamowienia/:id/przejscie', method: 'post', handler: obsluzPrzejscie },
  { path: '/panel/zamowienia/eksport', method: 'get', handler: obsluzEksport },
  { path: '/panel/discord/proba', method: 'post', handler: obsluzProbeDiscord },
  endpointKopii,
]
