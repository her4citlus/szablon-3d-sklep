import { defineConfig, devices } from '@playwright/test'
import 'dotenv/config'

/**
 * Testy przeglądarkowe spoza bramek: konto klienta, błędy formularza zamówienia, reset hasła,
 * powrót z przerwanej płatności i obsługa zamówień w panelu. Nie należą do `corepack pnpm bramki`
 * (dopięcie do bramek to osobna decyzja); uruchamia się je poleceniem:
 *
 *   corepack pnpm exec playwright test --config=playwright.dodatkowe.config.ts
 *
 * - Serwer dev z dostawcą `testowy` uruchamia człowiek (`PLATNOSCI_TESTOWE=1`), baza po `corepack pnpm seed`.
 *   Adres: E2E_BAZA_URL (domyślnie http://localhost:3210). Przy innym porcie serwer musi mieć ten sam
 *   adres w NEXT_PUBLIC_SERVER_URL, bo bramka testowa odsyła klienta pod adres sklepu.
 * - Limity prób sklepu liczy pamięć procesu serwera (z jednego IP: 5 rejestracji na godzinę,
 *   10 logowań na 15 minut, 20 nowych koszyków na godzinę). Jeden przebieg zużywa 2 rejestracje,
 *   4 logowania i ok. 11 koszyków, więc każdy przebieg uruchamiaj na świeżo uruchomionym serwerze
 *   (liczniki się zerują); drugi przebieg na tym samym serwerze w ciągu godziny trafi na limit koszyków.
 * - Testy dopisują do bazy konta i zamówienia z adresami @example.com (jak B2); cenę produktu
 *   i dane do przelewu przywracają same.
 * - Przeglądarka: systemowy Chrome, bez ponowień (jak bramki).
 */
const BAZA_URL = process.env.E2E_BAZA_URL ?? 'http://localhost:3210'

export default defineConfig({
  testDir: './tests/e2e/dodatkowe',
  globalSetup: './tests/e2e/pomocnicze/przygotowanie-dodatkowe.ts',
  globalTeardown: './tests/e2e/pomocnicze/sprzatanie-dodatkowe.ts',
  forbidOnly: true,
  retries: 0,
  workers: 1,
  fullyParallel: false,
  timeout: 240_000,
  expect: { timeout: 10_000 },
  outputDir: './test-results/dodatkowe',
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report/dodatkowe' }]],
  use: {
    baseURL: BAZA_URL,
    locale: 'pl-PL',
    // Serwer dev kompiluje stronę przy pierwszym wejściu (strona zamówienia: ok. 11 s), a kliknięcie
    // czeka na rozpoczętą nawigację — 10 s z bramek bywa za mało przy pierwszym przebiegu.
    actionTimeout: 30_000,
    // Pierwsze wejście do widoku dokumentu w panelu kompiluje go na serwerze dev dłużej niż 45 s.
    navigationTimeout: 120_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'dodatkowe',
      use: {
        ...devices['Desktop Chrome'],
        channel: 'chrome',
        viewport: { width: 1440, height: 900 },
      },
    },
  ],
})
