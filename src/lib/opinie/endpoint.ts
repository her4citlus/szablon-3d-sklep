/**
 * `POST /api/zamowienie/:id/opinia` — jedyne wejście do wystawienia opinii (`./zapisz.ts`).
 * Ciało: `{ token, produkt, ocena, tresc, podpis }`. Limit prób z jednego adresu ma własny licznik
 * (reguła limitu zamówień, klucz `opinia:<adres>`), liczy się każda nieudana próba, także ze złym
 * tokenem; udany zapis oddaje miejsce. Żądanie przesyłane kawałkami bez `Content-Length` odrzuca
 * wcześniej proxy (`src/proxy.ts`, 411), więc sprawdzenie nagłówka niżej obejmuje każde ciało.
 */
import type { Endpoint, PayloadRequest } from 'payload'

import {
  KOMUNIKAT_LIMITU,
  adresKlienta,
  cofnijLimit,
  sprawdzLimit,
} from '@/lib/bezpieczenstwo/limitProb'
import type { User } from '@/payload-types'
import type { WynikOpinii } from './typy'
import { wystawOpinie } from './zapisz'

/** Treść do 600 znaków (do 4 bajtów na znak) plus podpis, token i nawiasy JSON. */
export const MAKS_ROZMIAR_OPINII = 4 * 1024

const odpowiedz = (tresc: WynikOpinii, status: number, naglowki: HeadersInit = {}) =>
  Response.json(tresc, { status, headers: { 'Cache-Control': 'no-store', ...naglowki } })

const blad = (status: number, komunikat: string, naglowki: HeadersInit = {}) =>
  odpowiedz({ rodzaj: 'blad', komunikat, status }, status, naglowki)

export async function obsluzOpinie(req: PayloadRequest): Promise<Response> {
  const kluczLimitu = `opinia:${adresKlienta(req.headers)}`
  const limit = sprawdzLimit('zamowienie', kluczLimitu)
  if (!limit.dozwolone)
    return blad(429, KOMUNIKAT_LIMITU, { 'Retry-After': String(limit.ponowZaS) })

  if (Number(req.headers.get('content-length') ?? 0) > MAKS_ROZMIAR_OPINII) {
    return blad(413, 'Opinia jest za długa.')
  }
  let dane: unknown
  try {
    const surowe = req.text ? await req.text() : ''
    if (Buffer.byteLength(surowe, 'utf8') > MAKS_ROZMIAR_OPINII) {
      return blad(413, 'Opinia jest za długa.')
    }
    dane = JSON.parse(surowe)
  } catch {
    return blad(400, 'Nieprawidłowe dane formularza. Odśwież stronę i spróbuj ponownie.')
  }
  if (!dane || typeof dane !== 'object' || Array.isArray(dane)) {
    return blad(400, 'Nieprawidłowe dane formularza. Odśwież stronę i spróbuj ponownie.')
  }

  const uzytkownik =
    req.user && req.user.collection === 'users' ? (req.user as unknown as User) : null
  try {
    const wynik = await wystawOpinie(req.payload, {
      zamowienieId: String(req.routeParams?.id ?? ''),
      token: (dane as { token?: unknown }).token,
      uzytkownik,
      dane,
    })
    // Zapisana opinia oddaje miejsce w limicie: kupujący z zamówieniem na wiele produktów
    // oceni je wszystkie, a limit dalej hamuje zgadywanie tokenów i zalew błędnych żądań.
    if (wynik.status === 201) cofnijLimit('zamowienie', kluczLimitu)
    return odpowiedz(wynik.tresc, wynik.status)
  } catch (e) {
    req.payload.logger.error({ err: e, msg: 'Błąd przy zapisie opinii.' })
    return blad(500, 'Nie udało się zapisać opinii. Spróbuj ponownie za chwilę.')
  }
}

export const endpointOpinii: Endpoint = {
  path: '/zamowienie/:id/opinia',
  method: 'post',
  handler: obsluzOpinie,
}
