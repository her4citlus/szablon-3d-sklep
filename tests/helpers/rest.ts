/**
 * Wywołania REST Payload w procesie testu — przez te same handlery, które obsługują `/api/*`
 * w Next (`src/app/(payload)/api/[...slug]/route.ts`), bez uruchamiania serwera.
 */
import config from '@/payload.config'
import { REST_DELETE, REST_GET, REST_PATCH, REST_POST } from '@payloadcms/next/routes'

const ADRES = 'http://localhost:3210'

const handlery = {
  GET: REST_GET(config),
  POST: REST_POST(config),
  PATCH: REST_PATCH(config),
  DELETE: REST_DELETE(config),
}

export interface OdpowiedzRest {
  status: number
  json: Record<string, unknown>
  naglowki: Headers
}

export async function rest(
  metoda: keyof typeof handlery,
  sciezka: string,
  opcje: { body?: unknown; naglowki?: Record<string, string>; token?: string } = {},
): Promise<OdpowiedzRest> {
  const url = new URL(`/api${sciezka}`, ADRES)
  const naglowki = new Headers({ ...(opcje.naglowki ?? {}) })
  if (opcje.body !== undefined) naglowki.set('Content-Type', 'application/json')
  if (opcje.token) naglowki.set('Authorization', `JWT ${opcje.token}`)
  const zadanie = new Request(url, {
    method: metoda,
    headers: naglowki,
    body: opcje.body === undefined ? undefined : JSON.stringify(opcje.body),
  })
  const slug = url.pathname
    .replace(/^\/api\//, '')
    .split('/')
    .filter(Boolean)
  const odp = await handlery[metoda](zadanie, { params: Promise.resolve({ slug }) })
  let json: Record<string, unknown> = {}
  try {
    json = (await odp.json()) as Record<string, unknown>
  } catch {
    // bez treści JSON
  }
  return { status: odp.status, json, naglowki: odp.headers }
}

/** Logowanie przez REST; zwraca token JWT. */
export async function zalogujRest(email: string, haslo: string, ip = '10.0.0.1'): Promise<string> {
  const odp = await rest('POST', '/users/login', {
    body: { email, password: haslo },
    naglowki: { 'x-forwarded-for': ip },
  })
  const token = odp.json.token
  if (odp.status !== 200 || typeof token !== 'string') {
    throw new Error(`Logowanie nieudane (${odp.status}): ${JSON.stringify(odp.json)}`)
  }
  return token
}
