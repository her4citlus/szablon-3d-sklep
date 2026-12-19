import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { expect, request, type APIRequestContext } from '@playwright/test'

/**
 * Sesja administratora dla testów dodatkowych (`playwright.dodatkowe.config.ts`).
 *
 * Sklep liczy KAŻDE logowanie z jednego adresu IP (10 na 15 minut, `src/lib/bezpieczenstwo/limitProb.ts`),
 * także udane. Dlatego administrator loguje się raz na przebieg — w `przygotowanie-dodatkowe.ts` —
 * a testy panelu biorą jego ciasteczko z pliku sesji (Playwright `storageState`). Hasło nie trafia
 * do pliku ani do logów; w pliku jest tylko ciasteczko sesji (katalog `playwright/.auth/` jest w .gitignore).
 */

export const BAZA_URL = process.env.E2E_BAZA_URL ?? 'http://localhost:3210'
export const KATALOG_SESJI = path.resolve('playwright/.auth')
export const PLIK_SESJI_ADMINA = path.join(KATALOG_SESJI, 'administrator-dodatkowe.json')
export const PLIK_PLATNOSCI_PRZED = path.join(KATALOG_SESJI, 'platnosci-przed-dodatkowe.json')

/** Nazwa ciasteczka sesji Payload (domyślny prefiks `payload`). */
const CIASTECZKO_SESJI = 'payload-token'

interface StanSesji {
  cookies: { name: string; value: string }[]
}

/** Token JWT administratora z pliku sesji zapisanego przy przygotowaniu przebiegu. */
export async function tokenAdmina(): Promise<string> {
  const stan = JSON.parse(await readFile(PLIK_SESJI_ADMINA, 'utf8')) as StanSesji
  const token = stan.cookies.find((c) => c.name === CIASTECZKO_SESJI)?.value
  expect(token, `Brak ciasteczka ${CIASTECZKO_SESJI} w pliku sesji administratora`).toBeTruthy()
  return token!
}

/** Kontekst API z nagłówkiem administratora; po użyciu wywołaj `dispose()`. */
export async function apiAdmina(): Promise<APIRequestContext> {
  const token = await tokenAdmina()
  return request.newContext({
    baseURL: BAZA_URL,
    extraHTTPHeaders: { Authorization: `JWT ${token}` },
  })
}

/** Identyfikator produktu po adresie (`slug`); produkty opublikowane są czytelne publicznie. */
export async function idProduktu(api: APIRequestContext, slug: string): Promise<number | string> {
  const odp = await api.get(
    `/api/products?where[slug][equals]=${encodeURIComponent(slug)}&depth=0&limit=1`,
  )
  expect(odp.status(), `Odczyt produktu ${slug} przez API`).toBe(200)
  const { docs } = (await odp.json()) as { docs: { id: number | string }[] }
  expect(docs.length, `Brak produktu ${slug} (czy baza ma dane z \`corepack pnpm seed\`?)`).toBe(1)
  return docs[0].id
}

/** Cena bazowa produktu w groszach (pole `priceInPLN`). */
export async function cenaProduktu(api: APIRequestContext, id: number | string): Promise<number> {
  const odp = await api.get(`/api/products/${id}?depth=0`)
  expect(odp.status(), `Odczyt produktu ${id} jako administrator`).toBe(200)
  return ((await odp.json()) as { priceInPLN: number }).priceInPLN
}

/** Ustawia cenę bazową produktu (opublikowana wersja) — sprzątanie po teście ceny w panelu. */
export async function ustawCeneProduktu(
  api: APIRequestContext,
  id: number | string,
  grosze: number,
): Promise<void> {
  const odp = await api.patch(`/api/products/${id}`, {
    data: { priceInPLN: grosze, _status: 'published' },
  })
  expect(odp.status(), `Przywrócenie ceny produktu ${id} przez API`).toBe(200)
}
