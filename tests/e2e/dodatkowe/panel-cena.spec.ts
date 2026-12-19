import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test'

import {
  PLIK_SESJI_ADMINA,
  apiAdmina,
  cenaProduktu,
  idProduktu,
  ustawCeneProduktu,
} from '../pomocnicze/administrator'
import { oczekujKwoty, wejdz, wymagaj } from '../pomocnicze/kontrakt'
import { czekajNaHydratacjeElementu, kliknijPoHydratacji } from '../pomocnicze/panel'

/**
 * Pole ceny w panelu (`src/panel/kwota`): sprzedawca wpisuje złote, w bazie zostają grosze.
 * „49,50” zapisuje 49,50 zł widoczne w witrynie; „1.234,50” (dwa separatory) jest odrzucane
 * z komunikatem i nie zmienia ceny. Produkt bez rozmiarów (Brelok Heks), żeby cena w witrynie
 * była równa cenie bazowej. Po teście cena wraca do wartości sprzed testu (przez API).
 */

const SLUG = 'brelok-hex'

test.use({ storageState: PLIK_SESJI_ADMINA })

let api: APIRequestContext
let id: number | string
let cenaPrzed: number

test.beforeEach(async () => {
  api = await apiAdmina()
  id = await idProduktu(api, SLUG)
  cenaPrzed = await cenaProduktu(api, id)
})

test.afterEach(async () => {
  await ustawCeneProduktu(api, id, cenaPrzed)
  await api.dispose()
})

const ZAPISANO = 'Aktualizacja zakończona sukcesem'

/** Otwiera produkt w panelu na zakładce „Cena i warianty”; zwraca pole „Cena brutto”. */
async function poleCeny(page: Page): Promise<Locator> {
  await wejdz(page, `/admin/collections/products/${id}`)
  await kliknijPoHydratacji(page.getByRole('button', { name: 'Cena i warianty' }))
  const pole = page.getByLabel('Cena brutto')
  await expect(pole).toBeVisible()
  await czekajNaHydratacjeElementu(pole)
  await expect(pole, 'Cena przed testem w polu panelu').toHaveValue(kwotaWPolu(cenaPrzed))
  return pole
}

/** Grosze jako tekst pola panelu („15,00”). */
const kwotaWPolu = (grosze: number): string => (grosze / 100).toFixed(2).replace('.', ',')

/** Wpisuje kwotę klawisz po klawiszu, jak sprzedawca (każdy znak to osobna zmiana pola). */
async function wpiszKwote(pole: Locator, tekst: string): Promise<void> {
  await pole.fill('')
  await pole.pressSequentially(tekst)
  await pole.blur()
}

test('panel: cena „49,50” zapisuje 49,50 zł widoczne w witrynie', async ({ page }) => {
  const pole = await poleCeny(page)
  await wpiszKwote(pole, '49,50')
  await expect(pole).toHaveValue('49,50')
  await expect(pole).not.toHaveAttribute('aria-invalid', 'true')
  await page.getByRole('button', { name: 'Opublikuj zmiany' }).click()
  await expect(page.getByText(ZAPISANO)).toBeVisible()

  expect(await cenaProduktu(api, id), 'Cena w bazie po zapisie w panelu (grosze)').toBe(4950)
  await wejdz(page, `/produkt/${SLUG}`)
  await oczekujKwoty(await wymagaj(page, 'cena-produktu'), 4950, 'Cena Breloka Heks w witrynie')
})

test('panel: cena „1.234,50” wklejona naraz: komunikat, zapis niemożliwy, cena bez zmian', async ({
  page,
}) => {
  const pole = await poleCeny(page)
  // `fill` wstawia cały tekst jedną zmianą — jak wklejenie ze schowka.
  await pole.fill('1.234,50')
  await pole.blur()
  await expect(pole).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByRole('alert').filter({ hasText: 'Niejednoznaczny zapis' })).toContainText(
    'tysiące oddziel spacją, np. 1 234,50',
  )
  // Błędna kwota nie zmienia wartości pola, więc dokument nie ma zmian do zapisania.
  await expect(page.getByRole('button', { name: 'Opublikuj zmiany' })).toBeDisabled()
  expect(await cenaProduktu(api, id), 'Cena w bazie po odrzuconej kwocie').toBe(cenaPrzed)
})

/**
 * Był błąd sklepu: sprzedawca wpisuje „1.234,50” klawisz po klawiszu. Po drodze pole przyjmuje
 * poprawne kwoty „1”, „1.”, „1.2”, „1.23” (ostatnia to 1,23 zł), a od „1.234” pokazuje błąd. Pole
 * zostawiało wtedy w formularzu 1,23 zł, a widok dokumentu Payload nie waliduje formularza
 * w przeglądarce przed zapisem — zapis przechodził z ceną 1,23 zł. Teraz błędny tekst zamienia
 * wartość pola na znacznik, który serwer odrzuca (`src/panel/kwota`): zapis zablokowany, cena bez zmian.
 */
test('panel: cena „1.234,50” wpisywana klawisz po klawiszu nie zapisuje kwoty pośredniej', async ({
  page,
}) => {
  const pole = await poleCeny(page)
  await wpiszKwote(pole, '1.234,50')
  await expect(pole).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByRole('alert').filter({ hasText: 'Niejednoznaczny zapis' })).toBeVisible()

  const zapisz = page.getByRole('button', { name: 'Opublikuj zmiany' })
  if (await zapisz.isEnabled()) {
    await zapisz.click()
    // Panel najpierw pokazuje powiadomienie „w toku”; cenę czytamy dopiero po rozstrzygnięciu
    // próby zapisu (powiadomienie sukcesu albo błędu).
    await expect(
      page.locator(
        '[data-sonner-toast][data-type="success"], [data-sonner-toast][data-type="error"]',
      ),
    ).not.toHaveCount(0)
  }
  expect(await cenaProduktu(api, id), 'Cena w bazie po próbie zapisu błędnej kwoty').toBe(cenaPrzed)
})

/**
 * Wariant tego samego błędu: najpierw poprawna kwota „20,00” (dokument ma zmianę do zapisania),
 * potem wklejone naraz „1.234,50”. Pole nie może zostawić w formularzu 20,00 zł jako ważnej kwoty:
 * próba zapisu kończy się błędem przy polu, cena w bazie bez zmian.
 */
test('panel: „20,00”, potem wklejone „1.234,50”: zapis odrzucony, cena bez zmian', async ({
  page,
}) => {
  const pole = await poleCeny(page)
  await wpiszKwote(pole, '20,00')
  await expect(pole).toHaveValue('20,00')
  await pole.fill('1.234,50')
  await pole.blur()
  await expect(pole).toHaveAttribute('aria-invalid', 'true')

  const zapisz = page.getByRole('button', { name: 'Opublikuj zmiany' })
  await expect(
    zapisz,
    'Dokument ma zmianę (20,00 zł), więc przycisk zapisu jest aktywny',
  ).toBeEnabled()
  await zapisz.click()
  await expect(page.locator('[data-sonner-toast][data-type="error"]')).not.toHaveCount(0)
  await expect(page.getByText(ZAPISANO)).toHaveCount(0)
  await expect(pole, 'Błędny tekst zostaje w polu do poprawienia').toHaveValue('1.234,50')
  expect(await cenaProduktu(api, id), 'Cena w bazie po odrzuconym zapisie').toBe(cenaPrzed)
})
