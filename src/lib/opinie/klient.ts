/**
 * Wywołanie `POST /api/zamowienie/:id/opinia` z przeglądarki. Bez importów serwerowych.
 * Nie rzuca wyjątków: każdy problem wraca jako `{ rodzaj: 'blad' | 'bledy' }`.
 */
import type { IdDokumentu } from '@/lib/zamowienie/typy'
import type { WynikOpinii } from './typy'

const CZAS_ODPOWIEDZI_MS = 30_000
const BRAK_POLACZENIA = 'Nie udało się połączyć ze sklepem. Sprawdź internet i spróbuj ponownie.'
const BRAK_ODPOWIEDZI = 'Sklep nie odpowiedział na czas. Spróbuj ponownie za chwilę.'
const NIEOCZEKIWANY = 'Coś poszło nie tak po stronie sklepu. Spróbuj ponownie za chwilę.'

export interface DaneFormularzaOpinii {
  token: string | null
  produkt: IdDokumentu
  ocena: number
  tresc: string
  podpis: string
}

const jestObiektem = (w: unknown): w is Record<string, unknown> =>
  typeof w === 'object' && w !== null && !Array.isArray(w)

function czyWynik(w: unknown): w is WynikOpinii {
  if (!jestObiektem(w)) return false
  if (w.rodzaj === 'zapisano') return jestObiektem(w.opinia)
  if (w.rodzaj === 'bledy') return typeof w.komunikat === 'string' && jestObiektem(w.bledy)
  if (w.rodzaj === 'blad') return typeof w.komunikat === 'string' && typeof w.status === 'number'
  return false
}

export async function wyslijOpinie(
  zamowienieId: IdDokumentu,
  dane: DaneFormularzaOpinii,
): Promise<WynikOpinii> {
  let odpowiedz: Response
  try {
    odpowiedz = await fetch(`/api/zamowienie/${encodeURIComponent(String(zamowienieId))}/opinia`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dane.token ? dane : { ...dane, token: undefined }),
      signal: AbortSignal.timeout(CZAS_ODPOWIEDZI_MS),
    })
  } catch (blad) {
    const przerwano = blad instanceof DOMException && blad.name === 'TimeoutError'
    return { rodzaj: 'blad', komunikat: przerwano ? BRAK_ODPOWIEDZI : BRAK_POLACZENIA, status: 0 }
  }
  let tresc: unknown = null
  try {
    tresc = await odpowiedz.json()
  } catch {
    // Odpowiedź bez JSON — obsłużone niżej.
  }
  if (czyWynik(tresc)) return tresc
  return { rodzaj: 'blad', komunikat: NIEOCZEKIWANY, status: odpowiedz.status }
}
