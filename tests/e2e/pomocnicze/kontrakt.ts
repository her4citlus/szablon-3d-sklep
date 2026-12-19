import { expect, type Locator, type Page } from '@playwright/test'

/**
 * Kontrakt witryny z docs/TESTY.md w jednym miejscu. Każdy test woła elementy przez te funkcje,
 * żeby brak elementu kończył się komunikatem „brak data-testid=…”, a nie gołym timeoutem.
 */

export const TRASY = {
  glowna: '/',
  sklep: '/sklep',
  produkt: (slug: string) => `/produkt/${slug}`,
  zamowienie: '/zamowienie',
} as const

export const PRODUKT_WZORCOWY = {
  slug: 'wazon-spirala',
  nazwa: 'Wazon Spirala',
  cenaGrosze: 8900,
  kolorInny: 'Szałwia',
  rozmiarWiekszy: '24 cm',
  doplataRozmiaruGrosze: 3000,
} as const

export const DOSTAWY = {
  paczkomat: { klucz: 'paczkomat', cenaGrosze: 1699 },
  kurier: { klucz: 'kurier', cenaGrosze: 1999 },
} as const

export const DARMOWA_DOSTAWA_OD_GROSZY = 25000

/** Kolekcja zamówień w panelu Payload (wtyczka ecommerce: `orders`). */
export const KOLEKCJA_ZAMOWIEN = process.env.E2E_KOLEKCJA_ZAMOWIEN ?? 'orders'

/** Lokalizator po data-testid. */
export const tid = (page: Page | Locator, id: string): Locator =>
  page.locator(`[data-testid="${id}"]`)

/** Czeka na widoczny element kontraktu; przy braku podaje nazwę elementu i adres strony. */
export async function wymagaj(page: Page, id: string, opis = ''): Promise<Locator> {
  const element = tid(page, id).first()
  await expect(
    element,
    `Brak widocznego elementu data-testid="${id}" na ${new URL(page.url()).pathname}${opis ? ` (${opis})` : ''}`,
  ).toBeVisible()
  return element
}

/** Pole formularza zamówienia po atrybucie name. */
export async function pole(page: Page, nazwa: string): Promise<Locator> {
  const element = page.locator(`[name="${nazwa}"]`).first()
  await expect(
    element,
    `Brak pola formularza name="${nazwa}" na ${new URL(page.url()).pathname}`,
  ).toBeAttached()
  return element
}

/** Wejście na stronę z czytelnym błędem, gdy trasa nie istnieje albo serwer zwraca błąd. */
export async function wejdz(page: Page, sciezka: string): Promise<void> {
  const odpowiedz = await page.goto(sciezka, { waitUntil: 'domcontentloaded' })
  expect(odpowiedz, `Brak odpowiedzi dla ${sciezka}`).not.toBeNull()
  expect(
    odpowiedz!.status(),
    `Trasa ${sciezka} zwraca HTTP ${odpowiedz!.status()} (kontrakt: docs/TESTY.md)`,
  ).toBeLessThan(400)
}

/** „1 234,56 zł” → 123456 groszy. Zwraca NaN, gdy w tekście nie ma kwoty. */
export function grosze(tekst: string | null): number {
  const dopasowanie = (tekst ?? '').replace(/ | /g, ' ').match(/(\d[\d ]*)(?:,(\d{2}))?\s*zł/)
  if (!dopasowanie) return Number.NaN
  return Number(dopasowanie[1].replace(/ /g, '')) * 100 + Number(dopasowanie[2] ?? 0)
}

/** Czeka, aż kwota w elemencie będzie równa oczekiwanej (ceny przeliczają się po kliknięciu). */
export async function oczekujKwoty(
  element: Locator,
  groszeOczekiwane: number,
  opis: string,
): Promise<void> {
  await expect
    .poll(async () => grosze(await element.textContent()), {
      message: `${opis}: oczekiwano ${(groszeOczekiwane / 100).toFixed(2)} zł`,
      timeout: 10_000,
    })
    .toBe(groszeOczekiwane)
}

/** Przycisk z aria-pressed: kliknięcie i sprawdzenie stanu. */
export async function wybierz(przycisk: Locator, opis: string): Promise<void> {
  await przycisk.click()
  await expect(przycisk, `${opis}: po kliknięciu aria-pressed powinno być "true"`).toHaveAttribute(
    'aria-pressed',
    'true',
  )
}

/** Logowanie do panelu danymi z .env (SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD). */
export async function zalogujAdmina(page: Page): Promise<void> {
  const email = process.env.SEED_ADMIN_EMAIL
  const haslo = process.env.SEED_ADMIN_PASSWORD
  expect(
    email && haslo,
    'Brak SEED_ADMIN_EMAIL lub SEED_ADMIN_PASSWORD w .env (konto z `corepack pnpm seed`)',
  ).toBeTruthy()
  await wejdz(page, '/admin/login')
  await page.locator('#field-email').fill(email!)
  await page.locator('#field-password').fill(haslo!)
  await page.locator('button[type="submit"]').click()
  await expect(
    page,
    'Logowanie do panelu nie przeszło (czy konto z seeda istnieje?)',
  ).not.toHaveURL(/\/admin\/login/, {
    timeout: 30_000,
  })
}
