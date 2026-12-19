import { defineConfig, devices } from '@playwright/test'
import 'dotenv/config'

/**
 * Testy przeglądarkowe bramek B2, B4, B5, B6 (opis: docs/TESTY.md).
 *
 * - Przeglądarka: systemowy Chrome (`channel: 'chrome'`); nie pobieramy przeglądarek Playwright.
 * - Serwera nie uruchamiamy tutaj: robi to `narzedzia/bramki.mjs` (build produkcyjny na porcie 3210)
 *   albo człowiek (`corepack pnpm dev` / `corepack pnpm start`). Adres: E2E_BAZA_URL.
 * - Bez ponowień: bramka ma być powtarzalna, a nie „zielona za drugim razem”.
 */
const BAZA_URL = process.env.E2E_BAZA_URL ?? 'http://localhost:3210'
const chrome = { ...devices['Desktop Chrome'], channel: 'chrome' as const }
const telefon = {
  ...chrome,
  viewport: { width: 375, height: 812 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
}

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: ['zakup.spec.ts', 'dostepnosc.spec.ts', 'uklad.spec.ts', 'szybkosc.spec.ts'],
  globalSetup: './tests/e2e/pomocnicze/sprawdz-serwer.ts',
  forbidOnly: true,
  retries: 0,
  workers: 1,
  fullyParallel: false,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  outputDir: './test-results',
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: BAZA_URL,
    locale: 'pl-PL',
    actionTimeout: 10_000,
    navigationTimeout: 45_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'B2-telefon', testMatch: 'zakup.spec.ts', use: telefon },
    {
      name: 'B2-ekran',
      testMatch: 'zakup.spec.ts',
      use: { ...chrome, viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'B4',
      testMatch: 'dostepnosc.spec.ts',
      use: { ...chrome, viewport: { width: 1440, height: 900 } },
    },
    { name: 'B5', testMatch: 'szybkosc.spec.ts', use: telefon },
    { name: 'B6', testMatch: 'uklad.spec.ts', use: chrome },
  ],
})
