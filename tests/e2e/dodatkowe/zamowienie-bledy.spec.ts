import { expect, test, type Page } from '@playwright/test'

import { pole, wymagaj } from '../pomocnicze/kontrakt'
import {
  daneKlienta,
  unikalnyEmail,
  wazonDoZamowienia,
  wpiszDane,
  wybierzDostaweIPlatnosc,
} from '../pomocnicze/zakupy'

/**
 * Błędy formularza zamówienia (walidacja w przeglądarce, ten sam schemat co na serwerze):
 * komunikat przy każdym polu, `aria-invalid`, fokus na pierwszym polu z błędem i zdanie
 * „Popraw zaznaczone pola…”. Żadna próba nie dochodzi do serwera, więc test nie tworzy zamówień.
 */

const POPRAW_POLA = 'Popraw zaznaczone pola i wyślij zamówienie jeszcze raz.'

/** Pola tekstowe: `name` → identyfikator pola w formularzu (komunikat ma id `<id>-blad`). */
const POLA_TEKSTOWE = {
  email: 'zamowienie-email',
  telefon: 'zamowienie-telefon',
  imie: 'zamowienie-imie',
  nazwisko: 'zamowienie-nazwisko',
  ulica: 'zamowienie-ulica',
  kodPocztowy: 'zamowienie-kod',
  miasto: 'zamowienie-miasto',
} as const

async function wyslij(page: Page): Promise<void> {
  await (await wymagaj(page, 'zloz-zamowienie')).click()
}

/** Pole ma błąd: `aria-invalid`, komunikat pod polem z podaną treścią, opis błędu podpięty do pola. */
async function oczekujBleduPola(page: Page, id: string, tresc: string | RegExp): Promise<void> {
  const element = page.locator(`#${id}`)
  await expect(element, `Pole #${id} powinno mieć aria-invalid`).toHaveAttribute(
    'aria-invalid',
    'true',
  )
  await expect(page.locator(`#${id}-blad`), `Komunikat pod polem #${id}`).toHaveText(tresc)
  await expect(
    element,
    `Pole #${id} powinno wskazywać komunikat przez aria-describedby`,
  ).toHaveAttribute('aria-describedby', `${id}-blad`)
}

test.beforeEach(async ({ page }) => {
  await wazonDoZamowienia(page)
})

test('pusty formularz: komunikat przy każdym wymaganym polu i fokus na pierwszym', async ({
  page,
}) => {
  await wyslij(page)

  await expect(page.getByText(POPRAW_POLA)).toBeVisible()
  await expect(
    page.locator('#zamowienie-email'),
    'Fokus po błędach: pierwsze pole (e-mail)',
  ).toBeFocused()
  await oczekujBleduPola(page, POLA_TEKSTOWE.email, 'Podaj poprawny adres e-mail.')
  await oczekujBleduPola(page, POLA_TEKSTOWE.telefon, /Podaj numer telefonu/)
  for (const id of [
    POLA_TEKSTOWE.imie,
    POLA_TEKSTOWE.nazwisko,
    POLA_TEKSTOWE.ulica,
    POLA_TEKSTOWE.miasto,
  ]) {
    await oczekujBleduPola(page, id, 'To pole jest wymagane.')
  }
  await oczekujBleduPola(page, POLA_TEKSTOWE.kodPocztowy, 'Kod pocztowy w formacie 00-000.')
  await expect(page.locator('#zamowienie-dostawa-blad')).toHaveText('Wybierz sposób dostawy.')
  await expect(page.locator('#zamowienie-zgoda-blad')).toHaveText(
    'Zaakceptuj regulamin sklepu, aby złożyć zamówienie.',
  )
  // Formularz został na miejscu: żadne zamówienie nie powstało.
  await expect(page).toHaveURL(/\/zamowienie(\?|$)/)
})

test('zły kod pocztowy: błąd tylko przy kodzie i fokus na nim; poprawa zdejmuje błąd', async ({
  page,
}) => {
  await wpiszDane(page, { ...daneKlienta(unikalnyEmail('bledy')), kodPocztowy: '3000' })
  await wybierzDostaweIPlatnosc(page, 'kurier', 'przelew')
  await wyslij(page)

  await oczekujBleduPola(page, POLA_TEKSTOWE.kodPocztowy, 'Kod pocztowy w formacie 00-000.')
  await expect(page.locator(`#${POLA_TEKSTOWE.kodPocztowy}`)).toBeFocused()
  await expect(
    page.locator('[aria-invalid="true"]'),
    'Błąd powinien dotyczyć tylko kodu',
  ).toHaveCount(1)

  // Zmiana wartości zdejmuje błąd pola i zdanie „Popraw zaznaczone pola”.
  await (await pole(page, 'kodPocztowy')).fill('30-001')
  await expect(page.locator(`#${POLA_TEKSTOWE.kodPocztowy}`)).not.toHaveAttribute(
    'aria-invalid',
    /.*/,
  )
  await expect(page.getByText(POPRAW_POLA)).toHaveCount(0)
})

test('zły e-mail: błąd przy e-mailu i fokus na nim', async ({ page }) => {
  await wpiszDane(page, { ...daneKlienta('nieistotny@example.com'), email: 'ala@' })
  await wybierzDostaweIPlatnosc(page, 'kurier', 'przelew')
  await wyslij(page)

  await oczekujBleduPola(page, POLA_TEKSTOWE.email, 'Podaj poprawny adres e-mail.')
  await expect(page.locator(`#${POLA_TEKSTOWE.email}`)).toBeFocused()
  await expect(
    page.locator('[aria-invalid="true"]'),
    'Błąd powinien dotyczyć tylko e-maila',
  ).toHaveCount(1)
})

test('brak zgody na regulamin: zamówienie wstrzymane, fokus na polu zgody', async ({ page }) => {
  await wpiszDane(page, daneKlienta(unikalnyEmail('bledy')))
  await wybierzDostaweIPlatnosc(page, 'kurier', 'przelew')
  const zgoda = await pole(page, 'zgodaRegulamin')
  await zgoda.uncheck()
  await wyslij(page)

  await expect(page.locator('#zamowienie-zgoda-blad')).toHaveText(
    'Zaakceptuj regulamin sklepu, aby złożyć zamówienie.',
  )
  await expect(zgoda).toHaveAttribute('aria-invalid', 'true')
  await expect(zgoda, 'Fokus na polu zgody').toBeFocused()
  await expect(page).toHaveURL(/\/zamowienie(\?|$)/)
})
