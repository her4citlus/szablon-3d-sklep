/**
 * Proxy Next (dawniej middleware): limit rozmiaru ciała żądań do całego `/api/*` (A-02 i przegląd
 * bezpieczeństwa). Payload wczytuje i parsuje ciało każdego wbudowanego POST/PATCH/PUT przed kontrolą
 * dostępu, więc proxy odrzuca za duże żądanie, zanim Payload zacznie je czytać. Progi i powody:
 * `src/lib/bezpieczenstwo/limitCiala.ts`.
 * Żądanie z ciałem bez nagłówka Content-Length (przesył porcjami) też jest odrzucane — przeglądarki
 * zawsze go wysyłają przy `fetch` z tekstem lub FormData.
 */
import { NextResponse, type NextRequest } from 'next/server'

import {
  CIASTECZKO_SESJI,
  MAKS_CIALO_JSON,
  limitCiala,
  sesjaZPodpisem,
  tokenZZadania,
} from '@/lib/bezpieczenstwo/limitCiala'

export { MAKS_CIALO_JSON }
const METODY_Z_CIALEM = new Set(['POST', 'PATCH', 'PUT'])

function czyZalogowany(req: NextRequest): boolean {
  const token = tokenZZadania(req.headers, req.cookies.get(CIASTECZKO_SESJI)?.value)
  return token !== null && sesjaZPodpisem(token)
}

export function proxy(req: NextRequest): NextResponse {
  if (!METODY_Z_CIALEM.has(req.method)) return NextResponse.next()
  const naglowek = req.headers.get('content-length')
  if (naglowek === null) {
    if (req.headers.get('transfer-encoding')) {
      return NextResponse.json({ blad: 'Brak długości treści żądania.' }, { status: 411 })
    }
    return NextResponse.next()
  }
  const dlugosc = Number(naglowek)
  if (!Number.isFinite(dlugosc) || dlugosc < 0) {
    return NextResponse.json({ blad: 'Nieprawidłowa długość treści.' }, { status: 400 })
  }
  // Małe żądania przechodzą bez sprawdzania podpisu sesji.
  if (dlugosc <= MAKS_CIALO_JSON) return NextResponse.next()
  const limit = limitCiala({
    sciezka: req.nextUrl.pathname,
    typTresci: req.headers.get('content-type'),
    zalogowany: czyZalogowany(req),
  })
  if (dlugosc > limit) {
    return NextResponse.json({ blad: 'Żądanie jest za duże.' }, { status: 413 })
  }
  return NextResponse.next()
}

/**
 * Dwa wpisy, bo przesyłanie plików (multipart na `/api/media` i `/api/modele3d`) nie może przejść
 * przez proxy: Next buforuje ciało żądania objętego proxy i ucina je po
 * `experimental.proxyClientMaxBodySize` (next.config.ts). Tych żądań NIE chroni proxy ani same limity
 * plików (działają po sparsowaniu całego ciała), tylko bramka `src/lib/bezpieczenstwo/przesylanie.ts`
 * w route.ts (multipart na kolekcje plików wyłącznie od administratora) i limity `upload`
 * w `payload.config.ts`.
 * Wartość nagłówka matcher porównuje z rozróżnieniem wielkości liter: „Multipart/…” trafia do proxy
 * i dostaje zwykły próg z `limitCiala` (Payload takiego typu nie parsuje jako multipart).
 * Same literały: Next czyta ten obiekt statycznie podczas budowania (bez zmiennych). Lista tras musi
 * odpowiadać kolekcjom z `upload` — pilnuje tego test `tests/int/bezpieczenstwo/przesylanie.int.spec.ts`.
 * Jedyny wyjątek spoza kolekcji: dokładnie `/api/druk-z-pliku` (formularz z plikiem od gościa).
 * Jego limity (Content-Length przed czytaniem, bajty i czas czytania, liczba żądań naraz, limity
 * prób) sprawdza sam endpoint: `src/lib/drukZPliku/endpoint.ts` i `cialo.ts`; test w
 * `tests/int/drukZPliku/endpoint.int.spec.ts`.
 */
export const config = {
  matcher: [
    {
      source: '/api/:path*',
      missing: [{ type: 'header', key: 'content-type', value: 'multipart/form-data.*' }],
    },
    {
      source: '/api/((?!media(?:/|$)|modele3d(?:/|$)|druk-z-pliku$).*)',
      has: [{ type: 'header', key: 'content-type', value: 'multipart/form-data.*' }],
    },
  ],
}
