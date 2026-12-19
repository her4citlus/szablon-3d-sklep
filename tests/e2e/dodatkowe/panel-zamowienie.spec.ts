import { expect, test } from '@playwright/test'

import { DOSTAWY, PRODUKT_WZORCOWY, tid, wejdz } from '../pomocnicze/kontrakt'
import { zarejestruj } from '../pomocnicze/konto'
import {
  kliknijPoHydratacji,
  kontekstAdmina,
  oczekujStanuWPanelu,
  otworzZamowienie,
  potwierdzWPytaniu,
} from '../pomocnicze/panel'
import {
  daneKlienta,
  noweHaslo,
  unikalnyEmail,
  wazonDoZamowienia,
  wpiszDane,
  wybierzDostaweIPlatnosc,
  wyslijFormularz,
  zamowienieZeStrony,
} from '../pomocnicze/zakupy'

/**
 * Pełna obsługa zamówienia przelewem: klient (z kontem, żeby zobaczyć numer przesyłki) składa
 * zamówienie przelewem → sprzedawca w panelu oznacza wpłatę (pytanie z kwotą i numerem) →
 * „w druku” → „wysłane” z numerem przesyłki (najpierw odrzucony „abc”) → klient widzi stan
 * na stronie zamówienia i numer przesyłki w koncie. Dane do przelewu wpisuje przygotowanie przebiegu.
 */

const PRZEWOZNIK = 'InPost'
const NUMER_PRZESYLKI = 'TEST-123456'
const KWOTA =
  (PRODUKT_WZORCOWY.cenaGrosze +
    PRODUKT_WZORCOWY.doplataRozmiaruGrosze +
    DOSTAWY.kurier.cenaGrosze) /
  100
/** „138,99 zł” ze spacją zwykłą albo twardą przed „zł”. */
const WZOR_KWOTY = new RegExp(`${KWOTA.toFixed(2).replace('.', ',')}\\s*zł`)

test('panel: przelew → opłacone → w druku → wysłane z numerem przesyłki; klient widzi stan i numer', async ({
  page,
  browser,
}) => {
  const email = unikalnyEmail('panel-przelew')
  await zarejestruj(page, email, noweHaslo())
  await wazonDoZamowienia(page)
  await wpiszDane(page, { ...daneKlienta(email), email: undefined })
  await wybierzDostaweIPlatnosc(page, 'kurier', 'przelew')
  await wyslijFormularz(page)
  const zamowienie = await zamowienieZeStrony(page)
  await expect(tid(page, 'status-zamowienia').first()).toHaveText(/czeka na płatność/i)

  const admin = await kontekstAdmina(browser)
  try {
    const panel = await admin.newPage()
    const sekcja = await otworzZamowienie(panel, zamowienie.id, zamowienie.numer)
    await oczekujStanuWPanelu(sekcja, 'Czeka na płatność')

    // Wpłata: pytanie z kwotą i numerem zamówienia. Każdy krok przeładowuje stronę, więc przed
    // kliknięciem następnego przycisku czekamy na hydratację.
    await kliknijPoHydratacji(
      sekcja.getByRole('button', { name: 'Oznacz jako opłacone', exact: true }),
    )
    const pytanie = sekcja.getByRole('group', { name: 'Potwierdzenie wpłaty' })
    await expect(pytanie).toContainText(WZOR_KWOTY)
    await expect(pytanie).toContainText(zamowienie.numer)
    await potwierdzWPytaniu(pytanie.getByRole('button', { name: 'Tak, wpłata jest na koncie' }))
    await oczekujStanuWPanelu(sekcja, 'Opłacone')

    await kliknijPoHydratacji(sekcja.getByRole('button', { name: 'Oznacz: w druku', exact: true }))
    await oczekujStanuWPanelu(sekcja, 'W druku')

    // Wysyłka: „abc” to nie numer przesyłki — komunikat, stan bez zmian.
    await kliknijPoHydratacji(
      sekcja.getByRole('button', { name: 'Oznacz jako wysłane', exact: true }),
    )
    const przesylka = sekcja.getByRole('group', { name: 'Dane przesyłki' })
    await przesylka.getByLabel('Przewoźnik').fill(PRZEWOZNIK)
    await przesylka.getByLabel('Numer przesyłki').fill('abc')
    const wyslij = przesylka.getByRole('button', { name: 'Oznacz jako wysłane i powiadom klienta' })
    await wyslij.click()
    await expect(sekcja.getByRole('alert')).toContainText('Numer przesyłki: co najmniej 6')
    await oczekujStanuWPanelu(sekcja, 'W druku')

    await przesylka.getByLabel('Numer przesyłki').fill(NUMER_PRZESYLKI)
    await wyslij.click()
    await oczekujStanuWPanelu(sekcja, 'Wysłane')
    await expect(sekcja).toContainText(`${PRZEWOZNIK} ${NUMER_PRZESYLKI}`)
  } finally {
    await admin.close()
  }

  // Klient: strona zamówienia (odnośnik z e-maila) i szczegóły w koncie.
  await wejdz(page, zamowienie.adres)
  await expect(tid(page, 'status-zamowienia').first()).toHaveText(/wysłane/i)
  await expect(tid(page, 'numer-zamowienia').first()).toHaveText(zamowienie.numer)
  await wejdz(page, `/konto/zamowienia/${zamowienie.id}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Zamówienie ${zamowienie.numer}`)
  await expect(page.getByText('Wysłane', { exact: true })).toBeVisible()
  await expect(page.getByText(`${PRZEWOZNIK}, ${NUMER_PRZESYLKI}`)).toBeVisible()
})
