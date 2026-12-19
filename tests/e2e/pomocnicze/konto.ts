import { expect, type Page } from '@playwright/test'

import { wejdz } from './kontrakt'

/**
 * Konto klienta w witrynie: rejestracja, wylogowanie i logowanie przez formularze (`/rejestracja`,
 * `/wyloguj`, `/logowanie`). Każde wywołanie liczy się do limitów prób sklepu z jednego IP.
 */

/** Zakłada konto; sklep od razu loguje i prowadzi do `/konto`. */
export async function zarejestruj(page: Page, email: string, haslo: string): Promise<void> {
  await wejdz(page, '/rejestracja')
  await page.getByLabel('Imię i nazwisko').fill('Ala Testowa')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Hasło', { exact: true }).fill(haslo)
  await page.getByLabel('Powtórz hasło').fill(haslo)
  await page.getByRole('button', { name: 'Załóż konto' }).click()
  await expect(page, 'Po rejestracji oczekiwano przejścia do /konto').toHaveURL(/\/konto(\?|$)/, {
    timeout: 30_000,
  })
}

/** Wylogowanie przyciskiem na `/wyloguj`; potem `/konto` odsyła do logowania. */
export async function wyloguj(page: Page): Promise<void> {
  await wejdz(page, '/wyloguj')
  await page.getByRole('button', { name: 'Wyloguj', exact: true }).click()
  await expect(page.getByText(/Wylogowaliśmy Cię/)).toBeVisible()
  await wejdz(page, '/konto')
  await expect(page, 'Po wylogowaniu /konto powinno prowadzić do logowania').toHaveURL(
    /\/logowanie/,
  )
}

/** Logowanie formularzem; po nim `/konto`. */
export async function zaloguj(page: Page, email: string, haslo: string): Promise<void> {
  await wejdz(page, '/logowanie')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Hasło', { exact: true }).fill(haslo)
  await page.getByRole('button', { name: 'Zaloguj się', exact: true }).click()
  await expect(page, 'Po logowaniu oczekiwano przejścia do /konto').toHaveURL(/\/konto(\?|$)/, {
    timeout: 30_000,
  })
}
