/**
 * Bramka przesyłania plików przed Payload (waga MEDIUM). Payload parsuje multipart
 * w pamięci (busboy, `addDataAndFileToRequest`) PRZED kontrolą dostępu `access.create`, a trasy
 * kolekcji z `upload` (`/api/media`, `/api/modele3d`) nie przechodzą przez limit ciała w proxy
 * (`src/proxy.ts` — Next ucinałby w nim model 3D). Bez bramki niezalogowany mógłby kazać serwerowi
 * buforować w RAM duże żądania i trzymać je otwarte.
 *
 * Dlatego `src/app/(payload)/api/[...slug]/route.ts` opakowuje POST/PATCH/PUT: multipart na
 * kolekcję z `upload` od kogoś, kto nie jest zalogowanym administratorem, dostaje 401/403, zanim
 * ktokolwiek przeczyta ciało. Sesję sprawdza `payload.auth` (podpis, ważność i sesja konta, jak przy
 * każdym żądaniu Payload), rolę — ten sam `checkRole` co `adminOnly` w kolekcjach plików.
 * To, co przejdzie (administrator), ograniczają limity `upload` w `payload.config.ts`.
 *
 * Lista kolekcji pochodzi z konfiguracji Payload (każda kolekcja z `upload`), nie z ręcznego wpisu.
 * Jedyne ręczne miejsce to literały w matcherze `src/proxy.ts` (Next czyta go statycznie); ich
 * zgodność z konfiguracją sprawdza `tests/int/bezpieczenstwo/przesylanie.int.spec.ts`.
 */
import type { Payload } from 'payload'

import { checkRole } from '@/access/utilities'
import type { User } from '@/payload-types'

export interface ParametryTrasy {
  params: Promise<{ slug: string[] }>
}
export type ObslugaTrasy = (zadanie: Request, argumenty: ParametryTrasy) => Promise<Response>

/** Payload rozpoznaje multipart po `multipart/` w typie treści; tu bez względu na wielkość liter. */
const czyMultipart = (typTresci: string | null): boolean =>
  (typTresci ?? '').toLowerCase().includes('multipart/')

/** Slugi kolekcji z przesyłaniem plików (`upload`) w bieżącej konfiguracji Payload. */
export function kolekcjeZPlikami(payload: Payload): Set<string> {
  return new Set(
    payload.config.collections
      .filter((kolekcja) => Boolean(kolekcja.upload))
      .map((kolekcja) => kolekcja.slug),
  )
}

const odmowa = (status: 401 | 403, komunikat: string): Response =>
  Response.json({ errors: [{ message: komunikat }] }, { status })

/**
 * Pierwszy segment ścieżki tak, jak wybiera kolekcję Payload: `@payloadcms/next` koduje segmenty
 * z `params` przez `encodeURIComponent`, a `handleEndpoints` szuka po nim kolekcji.
 */
async function kolekcjaZTrasy(argumenty: ParametryTrasy): Promise<string | null> {
  const { slug } = await argumenty.params
  const pierwszy = slug?.[0]
  return pierwszy ? encodeURIComponent(pierwszy) : null
}

export function zOchronaPrzesylania(
  obsluga: ObslugaTrasy,
  pobierzPayload: () => Promise<Payload>,
): ObslugaTrasy {
  return async (zadanie, argumenty) => {
    if (!czyMultipart(zadanie.headers.get('content-type'))) return obsluga(zadanie, argumenty)
    const kolekcja = await kolekcjaZTrasy(argumenty)
    if (!kolekcja) return obsluga(zadanie, argumenty)
    const payload = await pobierzPayload()
    if (!kolekcjeZPlikami(payload).has(kolekcja)) return obsluga(zadanie, argumenty)

    const { user } = await payload.auth({ headers: zadanie.headers })
    if (!user) return odmowa(401, 'Zaloguj się jako administrator, aby przesłać plik.')
    if (user.collection !== 'users' || !checkRole(['admin'], user as unknown as User)) {
      return odmowa(403, 'Pliki może przesyłać tylko administrator.')
    }
    return obsluga(zadanie, argumenty)
  }
}
