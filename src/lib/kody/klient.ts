/**
 * Sprawdzenie kodu rabatowego z przeglądarki (`POST /api/kod-rabatowy`). Bez importów serwerowych.
 * Nie rzuca wyjątków: każdy problem wraca jako `{ dziala: false, komunikat }`.
 */
import type { WynikSprawdzeniaKodu } from './endpoint'

const ADRES = '/api/kod-rabatowy'
const CZAS_ODPOWIEDZI_MS = 15_000
const BRAK_POLACZENIA = 'Nie udało się sprawdzić kodu. Sprawdź internet i spróbuj ponownie.'

export type { WynikSprawdzeniaKodu }

export interface DaneSprawdzeniaKodu {
  kod: string
  koszyk: { id: number | string; sekret?: string }
  /** `klucz` wybranej dostawy; bez wybranej dostawy pomijamy. */
  dostawa?: string
}

const czyKluczeDostaw = (d: unknown): boolean =>
  d === null || (Array.isArray(d) && d.every((klucz) => typeof klucz === 'string'))

function czyWynik(w: unknown): w is WynikSprawdzeniaKodu {
  if (typeof w !== 'object' || w === null) return false
  const wynik = w as Record<string, unknown>
  if (wynik.dziala === true) return typeof wynik.kod === 'string' && czyKluczeDostaw(wynik.dostawy)
  return wynik.dziala === false && typeof wynik.komunikat === 'string'
}

export async function sprawdzKod(dane: DaneSprawdzeniaKodu): Promise<WynikSprawdzeniaKodu> {
  try {
    const odpowiedz = await fetch(ADRES, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dane),
      signal: AbortSignal.timeout(CZAS_ODPOWIEDZI_MS),
    })
    const tresc: unknown = await odpowiedz.json().catch(() => null)
    return czyWynik(tresc) ? tresc : { dziala: false, komunikat: BRAK_POLACZENIA }
  } catch {
    return { dziala: false, komunikat: BRAK_POLACZENIA }
  }
}
