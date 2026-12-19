import { expect, test } from '@playwright/test'

import { PRODUKT_WZORCOWY, tid, wymagaj } from '../pomocnicze/kontrakt'
import { otworzSzuflade } from '../pomocnicze/koszyk'
import {
  czekajNaGotowyFormularz,
  daneKlienta,
  unikalnyEmail,
  wazonDoZamowienia,
  wBramceTestowej,
  wpiszDane,
  wybierzDostaweIPlatnosc,
  wyslijFormularz,
  zamowienieZeStrony,
} from '../pomocnicze/zakupy'

/**
 * Powrót z odrzuconej płatności (docs/TESTY.md: `powrot-do-koszyka`, `sprobuj-ponownie`):
 * dostawca zgłasza płatność nieudaną → sklep anuluje zamówienie i zwalnia koszyk → strona
 * zamówienia mówi, że rzeczy wróciły do koszyka, a „Spróbuj ponownie” prowadzi do formularza
 * z tymi samymi rzeczami. Gość, unikalny e-mail.
 */
test('odrzucona płatność: rzeczy wracają do koszyka, „Spróbuj ponownie” prowadzi do formularza', async ({
  page,
}) => {
  await wazonDoZamowienia(page)
  await wpiszDane(page, daneKlienta(unikalnyEmail('powrot')))
  await wybierzDostaweIPlatnosc(page, 'paczkomat', 'testowy')
  await wyslijFormularz(page)
  await wBramceTestowej(page, 'Odrzuć płatność')

  await zamowienieZeStrony(page)
  await expect(tid(page, 'status-zamowienia').first()).toHaveText(/anulowane/i)
  const powrot = await wymagaj(
    page,
    'powrot-do-koszyka',
    'koszyk zwolniony po odrzuconej płatności',
  )
  await expect(powrot).toContainText('wróciły do koszyka')
  await expect(tid(page, 'koszyk-licznik').first(), 'Licznik koszyka po zwolnieniu').toHaveText(
    /\b1\b/,
  )

  const sprobuj = await wymagaj(page, 'sprobuj-ponownie')
  await expect(sprobuj).toHaveAttribute('href', '/zamowienie')
  await sprobuj.click()
  await expect(page).toHaveURL(/\/zamowienie(\?|$)/)
  await czekajNaGotowyFormularz(page)
  await expect(
    page.getByText(PRODUKT_WZORCOWY.nazwa).first(),
    'Formularz z rzeczami z koszyka',
  ).toBeVisible()

  await otworzSzuflade(page)
  const pozycje = tid(page, 'koszyk-pozycja')
  await expect(pozycje, 'W koszyku ta sama jedna pozycja co w anulowanym zamówieniu').toHaveCount(1)
  await expect(pozycje.first()).toContainText(PRODUKT_WZORCOWY.kolorInny)
  await expect(pozycje.first()).toContainText(PRODUKT_WZORCOWY.rozmiarWiekszy)
})
