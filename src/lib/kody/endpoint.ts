/**
 * `POST /api/kod-rabatowy` — sprawdzenie kodu w formularzu zamówienia („Mam kod”). Odpowiedź to
 * tylko „działa” albo „nie działa” z ogólnym powodem (`KOMUNIKATY_KODU`): nieistniejący, wyłączony,
 * wygasły, przed terminem i wyczerpany kod dają identyczną odpowiedź. Nic nie zużywa — użycie zajmuje
 * dopiero złożenie zamówienia, które sprawdza kod od nowa.
 *
 * Limit prób z jednego adresu (zgadywanie kodów): własny licznik w regule limitu zamówień,
 * jak „Zapłać teraz” (`src/lib/zamowienie/endpoint.ts`); każda próba się liczy.
 */
import type { Endpoint, Payload, PayloadRequest } from 'payload'
import { z } from 'zod'

import {
  KOMUNIKAT_LIMITU,
  adresKlienta,
  sprawdzLimit,
  type RegulaLimitu,
} from '@/lib/bezpieczenstwo/limitProb'
import { BladKoszyka, wycenKoszyk } from '@/lib/zamowienie/pozycje'
import { czyKoszykWolajacego } from '@/lib/zamowienie/skladanie'
import type { Cart, KodRabatowy, User } from '@/payload-types'
import { ocenWpisKodu } from './wycena'
import { KOMUNIKATY_KODU, MAKS_DLUGOSC_WPISU, normalizujKod } from './zasady'

export const LIMIT_SPRAWDZEN_KODU: RegulaLimitu = { limit: 10, oknoMs: 10 * 60_000 }
const MAKS_ROZMIAR_ZADANIA = 2 * 1024

/**
 * `dostawy` — klucze dostaw objętych działającym kodem (`null` — każda), żeby formularz pokazał
 * 0 zł przy właściwych opcjach. Klient poznaje je dopiero po wpisaniu działającego kodu.
 */
export type WynikSprawdzeniaKodu =
  { dziala: true; kod: string; dostawy: string[] | null } | { dziala: false; komunikat: string }

export interface OdpowiedzSprawdzeniaKodu {
  status: number
  tresc: WynikSprawdzeniaKodu
}

const KOMUNIKAT_KOSZYKA = 'Nie znaleziono koszyka. Odśwież stronę i spróbuj ponownie.'
const KOMUNIKAT_DANYCH = 'Nieprawidłowe żądanie. Odśwież stronę i spróbuj ponownie.'

const schematSprawdzenia = z.object({
  kod: z.string().max(MAKS_DLUGOSC_WPISU),
  koszyk: z.object({
    id: z.union([z.number().int().positive(), z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)]),
    sekret: z
      .string()
      .regex(/^[a-f0-9]{40}$/)
      .optional(),
  }),
  /** `klucz` wybranej dostawy; bez niego ograniczenie do dostaw nie jest sprawdzane. */
  dostawa: z.string().max(64).optional(),
})

const nieDziala = (status: number, komunikat: string): OdpowiedzSprawdzeniaKodu => ({
  status,
  tresc: { dziala: false, komunikat },
})

async function idDostawy(payload: Payload, klucz: string | undefined) {
  if (!klucz) return null
  const wynik = await payload.find({
    collection: 'dostawy',
    where: { klucz: { equals: klucz } },
    limit: 1,
    depth: 0,
    overrideAccess: false,
  })
  return wynik.docs[0]?.id ?? null
}

/** Klucze dostaw objętych kodem; pusta lista w kodzie znaczy „każda dostawa” (`null`). */
async function kluczeDostawKodu(
  payload: Payload,
  dostawy: KodRabatowy['dostawy'],
): Promise<string[] | null> {
  const id = (dostawy ?? []).map((d) => (typeof d === 'object' ? d.id : d))
  if (id.length === 0) return null
  const wynik = await payload.find({
    collection: 'dostawy',
    where: { id: { in: id } },
    limit: id.length,
    depth: 0,
    pagination: false,
    overrideAccess: false,
  })
  return wynik.docs.map((d) => d.klucz)
}

/** Rdzeń endpointu (bez limitu prób), przyjmujący `payload` jawnie — do testów. */
export async function sprawdzKodNaSerwerze(
  payload: Payload,
  argumenty: { dane: unknown; uzytkownik: User | null },
): Promise<OdpowiedzSprawdzeniaKodu> {
  const walidacja = schematSprawdzenia.safeParse(argumenty.dane)
  if (!walidacja.success) return nieDziala(400, KOMUNIKAT_DANYCH)
  const dane = walidacja.data

  const koszyk = (await payload.findByID({
    collection: 'carts',
    id: dane.koszyk.id,
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
  })) as Cart | null
  if (!koszyk || !czyKoszykWolajacego(koszyk, dane.koszyk.sekret, argumenty.uzytkownik)) {
    return nieDziala(404, KOMUNIKAT_KOSZYKA)
  }

  let kwotaPozycjiGrosze: number
  try {
    const pozycje = await wycenKoszyk(payload, koszyk)
    kwotaPozycjiGrosze = pozycje.reduce((s, p) => s + p.wartoscGrosze, 0)
  } catch (e) {
    if (e instanceof BladKoszyka) return nieDziala(409, e.komunikat)
    throw e
  }

  const { ocena, kod } = await ocenWpisKodu(payload, dane.kod, {
    kwotaPozycjiGrosze,
    idDostawy: await idDostawy(payload, dane.dostawa),
  })
  if (!ocena.ok || !kod) {
    return nieDziala(200, KOMUNIKATY_KODU[ocena.ok ? 'niewazny' : ocena.powod])
  }
  return {
    status: 200,
    tresc: {
      dziala: true,
      kod: normalizujKod(kod.kod),
      dostawy: await kluczeDostawKodu(payload, kod.dostawy),
    },
  }
}

const odpowiedz = (tresc: WynikSprawdzeniaKodu, status: number, naglowki: HeadersInit = {}) =>
  Response.json(tresc, { status, headers: { 'Cache-Control': 'no-store', ...naglowki } })

export async function obsluzSprawdzenieKodu(req: PayloadRequest): Promise<Response> {
  const limit = sprawdzLimit(
    'zamowienie',
    `kod-rabatowy:${adresKlienta(req.headers)}`,
    Date.now(),
    LIMIT_SPRAWDZEN_KODU,
  )
  if (!limit.dozwolone) {
    return odpowiedz({ dziala: false, komunikat: KOMUNIKAT_LIMITU }, 429, {
      'Retry-After': String(limit.ponowZaS),
    })
  }
  if (Number(req.headers.get('content-length') ?? 0) > MAKS_ROZMIAR_ZADANIA) {
    return odpowiedz({ dziala: false, komunikat: KOMUNIKAT_DANYCH }, 413)
  }
  let dane: unknown
  try {
    const surowe = req.text ? await req.text() : ''
    if (Buffer.byteLength(surowe, 'utf8') > MAKS_ROZMIAR_ZADANIA) {
      return odpowiedz({ dziala: false, komunikat: KOMUNIKAT_DANYCH }, 413)
    }
    dane = JSON.parse(surowe)
  } catch {
    return odpowiedz({ dziala: false, komunikat: KOMUNIKAT_DANYCH }, 400)
  }

  const uzytkownik =
    req.user && req.user.collection === 'users' ? (req.user as unknown as User) : null
  try {
    const wynik = await sprawdzKodNaSerwerze(req.payload, { dane, uzytkownik })
    return odpowiedz(wynik.tresc, wynik.status)
  } catch (e) {
    req.payload.logger.error({ err: e, msg: 'Błąd przy sprawdzaniu kodu rabatowego.' })
    return odpowiedz(
      { dziala: false, komunikat: 'Nie udało się sprawdzić kodu. Spróbuj ponownie za chwilę.' },
      500,
    )
  }
}

export const endpointKoduRabatowego: Endpoint = {
  path: '/kod-rabatowy',
  method: 'post',
  handler: obsluzSprawdzenieKodu,
}
