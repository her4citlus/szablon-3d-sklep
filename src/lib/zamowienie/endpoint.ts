/**
 * `POST /api/zamowienie` — jedyne wejście do złożenia zamówienia (endpoint Payload, więc zalogowany
 * klient jest rozpoznany z ciasteczka sesji z kontrolą CSRF Payload).
 */
import type { Endpoint, PayloadRequest } from 'payload'

import {
  KOMUNIKAT_LIMITU,
  adresKlienta,
  cofnijLimit,
  kluczEmail,
  sprawdzLimit,
} from '@/lib/bezpieczenstwo/limitProb'
import { uruchomPorzadkiOkazjonalnie } from '@/lib/porzadki'
import type { User } from '@/payload-types'
import { ponowPlatnosc } from './ponownaPlatnosc'
import { NAGLOWEK_IDEMPOTENCJI } from './schemat'
import { zlozZamowienieNaSerwerze } from './skladanie'
import type { WynikZamowienia } from './typy'

export const MAKS_ROZMIAR_ZADANIA = 32 * 1024

const odpowiedz = (tresc: WynikZamowienia, status: number, naglowki: HeadersInit = {}) =>
  Response.json(tresc, { status, headers: { 'Cache-Control': 'no-store', ...naglowki } })

const blad = (status: number, komunikat: string, naglowki: HeadersInit = {}) =>
  odpowiedz({ rodzaj: 'blad', komunikat, status }, status, naglowki)

export async function obsluzZamowienie(req: PayloadRequest): Promise<Response> {
  const limit = sprawdzLimit('zamowienie', adresKlienta(req.headers))
  if (!limit.dozwolone)
    return blad(429, KOMUNIKAT_LIMITU, { 'Retry-After': String(limit.ponowZaS) })

  if (Number(req.headers.get('content-length') ?? 0) > MAKS_ROZMIAR_ZADANIA) {
    return blad(413, 'Formularz ma za dużo danych. Skróć uwagi do zamówienia i spróbuj ponownie.')
  }
  let dane: unknown
  try {
    const surowe = req.text ? await req.text() : ''
    if (Buffer.byteLength(surowe, 'utf8') > MAKS_ROZMIAR_ZADANIA) return blad(413, 'Formularz ma za dużo danych. Skróć uwagi do zamówienia i spróbuj ponownie.')
    dane = JSON.parse(surowe)
  } catch {
    return blad(400, 'Nieprawidłowe dane formularza. Odśwież stronę i spróbuj ponownie.')
  }

  // A-11: limit ZŁOŻONYCH zamówień na adres e-mail i na adres IP w ciągu doby (każde = e-mail do
  // klienta). Miejsce rezerwujemy przed złożeniem (równoległe żądania nie przeskoczą limitu)
  // i oddajemy, gdy zamówienie nie powstało (błąd formularza, powtórka z tym samym kluczem).
  // Odmowa wygląda tak samo jak każdy inny limit.
  const email = kluczEmail((dane as { email?: unknown } | null)?.email)
  const ip = adresKlienta(req.headers)
  const zwolnijRezerwacje = () => {
    if (email) cofnijLimit('zamowienieEmail', email)
    cofnijLimit('zamowienieIpDoba', ip)
  }
  const naEmail = email ? sprawdzLimit('zamowienieEmail', email) : { dozwolone: true, ponowZaS: 0 }
  const naIp = sprawdzLimit('zamowienieIpDoba', ip)
  if (!naEmail.dozwolone || !naIp.dozwolone) {
    zwolnijRezerwacje()
    const za = Math.max(naEmail.ponowZaS, naIp.ponowZaS)
    return blad(429, KOMUNIKAT_LIMITU, { 'Retry-After': String(za) })
  }

  const uzytkownik =
    req.user && req.user.collection === 'users' ? (req.user as unknown as User) : null
  try {
    const wynik = await zlozZamowienieNaSerwerze(req.payload, {
      dane,
      kluczIdempotencji: req.headers.get(NAGLOWEK_IDEMPOTENCJI),
      uzytkownik,
    })
    if (wynik.status === 201) uruchomPorzadkiOkazjonalnie(req.payload)
    else zwolnijRezerwacje()
    return odpowiedz(wynik.tresc, wynik.status)
  } catch (e) {
    zwolnijRezerwacje()
    req.payload.logger.error({ err: e, msg: 'Błąd podczas składania zamówienia.' })
    return blad(500, 'Nie udało się złożyć zamówienia. Spróbuj ponownie za chwilę.')
  }
}

export const endpointZamowienia: Endpoint = {
  path: '/zamowienie',
  method: 'post',
  handler: obsluzZamowienie,
}

/** Ciało „Zapłać teraz”: tylko token dostępu z adresu strony zamówienia. */
const MAKS_ROZMIAR_PONOWNEJ_PLATNOSCI = 2 * 1024

/**
 * `POST /api/zamowienie/:id/platnosc` — „Zapłać teraz” (`./ponownaPlatnosc.ts`). Limit prób
 * z jednego adresu ma własny licznik (reguła limitu zamówień), więc nie zjada limitu składania
 * zamówień; liczy się każda próba, także ze złym tokenem.
 */
export async function obsluzPonownaPlatnosc(req: PayloadRequest): Promise<Response> {
  const limit = sprawdzLimit('zamowienie', `ponowna-platnosc:${adresKlienta(req.headers)}`)
  if (!limit.dozwolone)
    return blad(429, KOMUNIKAT_LIMITU, { 'Retry-After': String(limit.ponowZaS) })

  if (Number(req.headers.get('content-length') ?? 0) > MAKS_ROZMIAR_PONOWNEJ_PLATNOSCI) {
    return blad(413, 'Nie udało się otworzyć płatności. Odśwież stronę i spróbuj ponownie.')
  }
  let token: unknown = null
  try {
    const surowe = req.text ? await req.text() : ''
    if (Buffer.byteLength(surowe, 'utf8') > MAKS_ROZMIAR_PONOWNEJ_PLATNOSCI) {
      return blad(413, 'Nie udało się otworzyć płatności. Odśwież stronę i spróbuj ponownie.')
    }
    token = surowe ? (JSON.parse(surowe) as { token?: unknown } | null)?.token : null
  } catch {
    return blad(400, 'Coś poszło nie tak. Odśwież stronę i spróbuj ponownie.')
  }

  const uzytkownik =
    req.user && req.user.collection === 'users' ? (req.user as unknown as User) : null
  try {
    const wynik = await ponowPlatnosc(req.payload, {
      id: String(req.routeParams?.id ?? ''),
      token,
      uzytkownik,
    })
    return odpowiedz(wynik.tresc, wynik.status)
  } catch (e) {
    req.payload.logger.error({ err: e, msg: 'Błąd przy ponownym otwieraniu płatności.' })
    return blad(500, 'Nie udało się otworzyć płatności. Spróbuj ponownie za chwilę.')
  }
}

export const endpointPonownejPlatnosci: Endpoint = {
  path: '/zamowienie/:id/platnosc',
  method: 'post',
  handler: obsluzPonownaPlatnosc,
}
