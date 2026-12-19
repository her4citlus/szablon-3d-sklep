import {
  expect,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test'

import { BAZA_URL, PLIK_SESJI_ADMINA } from './administrator'
import { KOLEKCJA_ZAMOWIEN, wejdz } from './kontrakt'

/**
 * Panel sprzedawcy (Payload) w testach dodatkowych. Administrator ma sesję z przygotowania
 * przebiegu (`przygotowanie-dodatkowe.ts`), więc testy panelu nie logują się same.
 */

/**
 * `AkcjeZamowienia` pomija „Tak” kliknięte szybciej niż 400 ms po otwarciu pytania (ochrona przed
 * podwójnym kliknięciem, `CZAS_NA_DECYZJE_MS`). Test klika szybciej niż człowiek, więc odczekuje ten
 * czas z zapasem — to jedyne miejsce z czekaniem na czas, bo komponent nie daje innego sygnału.
 */
const CZAS_NA_DECYZJE_MS = 400 + 200

/**
 * Czeka, aż React podepnie obsługę zdarzeń pod element (hydratacja panelu). Panel Payload rysuje
 * przyciski na serwerze, a kliknięcie przed hydratacją przepada bez śladu (np. zakładka nie
 * przełącza się, pytanie się nie otwiera). React dopisuje węzłom `__reactProps…` przy hydratacji.
 */
export async function czekajNaHydratacjeElementu(element: Locator): Promise<void> {
  await expect
    .poll(
      () =>
        element.evaluate((wezel) => Object.keys(wezel).some((k) => k.startsWith('__reactProps'))),
      { message: 'Element panelu nie został zhydratowany', timeout: 60_000 },
    )
    .toBe(true)
}

/** Kliknięcie przycisku panelu dopiero po jego hydratacji. */
export async function kliknijPoHydratacji(element: Locator): Promise<void> {
  await czekajNaHydratacjeElementu(element)
  await element.click()
}

/** Osobny kontekst przeglądarki z sesją administratora (obok kontekstu klienta w tym samym teście). */
export async function kontekstAdmina(browser: Browser): Promise<BrowserContext> {
  return browser.newContext({
    baseURL: BAZA_URL,
    storageState: PLIK_SESJI_ADMINA,
    locale: 'pl-PL',
    viewport: { width: 1440, height: 900 },
  })
}

/** Otwiera zamówienie w panelu; zwraca sekcję „Zamówienie <numer>” z akcjami i stanem. */
export async function otworzZamowienie(page: Page, id: string, numer: string): Promise<Locator> {
  await wejdz(page, `/admin/collections/${KOLEKCJA_ZAMOWIEN}/${id}`)
  const sekcja = page.getByRole('region', { name: `Zamówienie ${numer}` })
  await expect(sekcja, `Panel: brak sekcji zamówienia ${numer}`).toBeVisible({ timeout: 45_000 })
  return sekcja
}

/** Stan zamówienia w nagłówku sekcji panelu (np. „Opłacone”). */
export async function oczekujStanuWPanelu(sekcja: Locator, stan: string): Promise<void> {
  await expect(sekcja.locator('header'), `Panel: stan zamówienia „${stan}”`).toContainText(stan, {
    timeout: 30_000,
  })
}

/** Kliknięcie przycisku w otwartym pytaniu (po czasie na decyzję, patrz `CZAS_NA_DECYZJE_MS`). */
export async function potwierdzWPytaniu(przycisk: Locator): Promise<void> {
  await expect(przycisk).toBeVisible()
  await przycisk.page().waitForTimeout(CZAS_NA_DECYZJE_MS)
  await przycisk.click()
}
