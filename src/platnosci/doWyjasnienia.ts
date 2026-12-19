/**
 * Sprawy „płatność do sprawdzenia” (kolekcja `sprawy-platnosci`, `src/collections/SprawyPlatnosci.ts`):
 * webhook z niezgodną kwotą, zamówienie online bez potwierdzenia ponad dobę, zwrot, spór albo druga
 * wpłata (`./sprawyPoPlatnosci.ts`). Każda sprawa to osobny wpis — nowa nie nadpisuje starszej.
 * Stanu zamówienia NIE zmienia — rozstrzyga sprzedawca w panelu.
 */
import { ValidationError, type Payload } from 'payload'

import type { PowodDoWyjasnienia } from '@/collections/Zamowienia/niezawodnosc'
import type { IdDokumentu } from '@/lib/zamowienie/typy'
import type { SprawaPlatnosci } from '@/payload-types'

export interface SprawaDoWyjasnienia {
  powod: PowodDoWyjasnienia
  dostawca: string
  idPlatnosci: string | null
  kwotaGrosze?: number | null
  waluta?: string | null
}

const POLE_KLUCZA = 'klucz'

/**
 * Tożsamość sprawy: zamówienie, powód, id płatności u dostawcy i kwota. Ta sama sprawa zgłoszona
 * drugi raz (powtórka zdarzenia) ma ten sam klucz; kolejny częściowy zwrot tej samej płatności
 * (inna kwota) — inny. Ten sam wzór składa migracja `20261217_*_sprawy_platnosci` w SQL.
 */
export function kluczSprawy(zamowienieId: IdDokumentu, sprawa: SprawaDoWyjasnienia): string {
  return [zamowienieId, sprawa.powod, sprawa.idPlatnosci ?? '', sprawa.kwotaGrosze ?? ''].join('|')
}

/** Odrzucony przez unikalny indeks `klucz` — ta sama sprawa jest już w bazie (powtórka). */
function czyPowtorzonyKlucz(blad: unknown): boolean {
  if (blad instanceof ValidationError) {
    return blad.data.errors.some((e) => e.path === POLE_KLUCZA)
  }
  const tekst = blad instanceof Error ? `${blad.message} ${String(blad.cause ?? '')}` : ''
  return /UNIQUE constraint failed: sprawy_platnosci\.klucz/.test(tekst)
}

async function czyJuzJest(payload: Payload, klucz: string): Promise<boolean> {
  const { totalDocs } = await payload.count({
    collection: 'sprawy-platnosci',
    where: { [POLE_KLUCZA]: { equals: klucz } },
    overrideAccess: true,
  })
  return totalDocs > 0
}

/**
 * Zapisuje sprawę. `true`, gdy to nowa sprawa — tylko wtedy warto powiadomić sprzedawcę; `false`,
 * gdy taka sama była już odnotowana (także gdy równoległa dostawa tego samego zdarzenia zapisała
 * ją chwilę wcześniej: rozstrzyga unikalny indeks w bazie). Inny błąd zapisu rzuca (wołający
 * decyduje, czy dostawca ma ponowić).
 */
export async function oznaczDoWyjasnienia(
  payload: Payload,
  zamowienieId: IdDokumentu,
  sprawa: SprawaDoWyjasnienia,
): Promise<boolean> {
  // Tylko dodatnia liczba całkowita (także zapisana cyframi): „”, „1e3” czy „0x10” to błąd, nie id.
  const idZamowienia = /^[1-9]\d*$/.test(String(zamowienieId)) ? Number(zamowienieId) : NaN
  if (!Number.isSafeInteger(idZamowienia)) {
    throw new Error(`Sprawa płatności: nieprawidłowe id zamówienia ${String(zamowienieId)}.`)
  }
  const klucz = kluczSprawy(idZamowienia, sprawa)
  if (await czyJuzJest(payload, klucz)) return false
  try {
    await payload.create({
      collection: 'sprawy-platnosci',
      data: {
        zamowienie: idZamowienia,
        powod: sprawa.powod,
        zgloszonoO: new Date().toISOString(),
        kwotaGrosze: sprawa.kwotaGrosze ?? null,
        waluta: sprawa.waluta ? sprawa.waluta.toUpperCase() : null,
        dostawca: sprawa.dostawca,
        idPlatnosci: sprawa.idPlatnosci,
        klucz,
      },
      overrideAccess: true,
      depth: 0,
    })
    return true
  } catch (blad) {
    if (czyPowtorzonyKlucz(blad)) return false
    throw blad
  }
}

/** Wszystkie sprawy zamówienia, od najstarszej (panel, testy). */
export async function sprawyZamowienia(
  payload: Payload,
  zamowienieId: IdDokumentu,
): Promise<SprawaPlatnosci[]> {
  const { docs } = await payload.find({
    collection: 'sprawy-platnosci',
    where: { zamowienie: { equals: zamowienieId } },
    sort: ['zgloszonoO', 'id'],
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })
  return docs
}
