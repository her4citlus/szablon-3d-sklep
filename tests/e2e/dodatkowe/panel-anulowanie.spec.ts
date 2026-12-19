import { expect, test } from '@playwright/test'

import { tid, wejdz } from '../pomocnicze/kontrakt'
import {
  kliknijPoHydratacji,
  kontekstAdmina,
  oczekujStanuWPanelu,
  otworzZamowienie,
  potwierdzWPytaniu,
} from '../pomocnicze/panel'
import {
  daneKlienta,
  unikalnyEmail,
  wazonDoZamowienia,
  wpiszDane,
  wybierzDostaweIPlatnosc,
  wyslijFormularz,
  zamowienieZeStrony,
} from '../pomocnicze/zakupy'

/**
 * Anulowanie nieopłaconego zamówienia w panelu: pytanie o potwierdzenie („Nie anuluj” niczego
 * nie zmienia), potem „Tak, anuluj zamówienie” → stan „Anulowane” bez dalszych kroków, a klient
 * widzi anulowanie na stronie zamówienia. Gość, przelew, unikalny e-mail.
 */
test('panel: anulowanie nieopłaconego zamówienia z potwierdzeniem', async ({ page, browser }) => {
  await wazonDoZamowienia(page)
  await wpiszDane(page, daneKlienta(unikalnyEmail('panel-anulowanie')))
  await wybierzDostaweIPlatnosc(page, 'kurier', 'przelew')
  await wyslijFormularz(page)
  const zamowienie = await zamowienieZeStrony(page)

  const admin = await kontekstAdmina(browser)
  try {
    const panel = await admin.newPage()
    const sekcja = await otworzZamowienie(panel, zamowienie.id, zamowienie.numer)
    await oczekujStanuWPanelu(sekcja, 'Czeka na płatność')

    const anuluj = sekcja.getByRole('button', { name: 'Anuluj zamówienie', exact: true })
    const pytanie = sekcja.getByRole('group', { name: 'Potwierdzenie anulowania' })

    // Rezygnacja: pytanie znika, stan bez zmian.
    await kliknijPoHydratacji(anuluj)
    await expect(pytanie).toContainText('Anulowania nie da się cofnąć.')
    await pytanie.getByRole('button', { name: 'Nie anuluj' }).click()
    await expect(pytanie).toHaveCount(0)
    await oczekujStanuWPanelu(sekcja, 'Czeka na płatność')

    await anuluj.click()
    await potwierdzWPytaniu(pytanie.getByRole('button', { name: 'Tak, anuluj zamówienie' }))
    await oczekujStanuWPanelu(sekcja, 'Anulowane')
    // Z anulowanego przelewu nie ma dalszych kroków.
    await expect(sekcja.getByRole('button', { name: 'Oznacz jako opłacone' })).toHaveCount(0)
    await expect(sekcja.getByRole('button', { name: 'Anuluj zamówienie' })).toHaveCount(0)
  } finally {
    await admin.close()
  }

  await wejdz(page, zamowienie.adres)
  await expect(tid(page, 'status-zamowienia').first()).toHaveText(/anulowane/i)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Zamówienie anulowane')
})
