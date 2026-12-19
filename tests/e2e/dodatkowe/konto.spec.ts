import { expect, test, type Page } from '@playwright/test'

import { pole, tid, wejdz } from '../pomocnicze/kontrakt'
import { wyloguj, zaloguj, zarejestruj } from '../pomocnicze/konto'
import {
  daneKlienta,
  dodajWazon,
  noweHaslo,
  type DaneKlienta,
  type Zamowienie,
  oczekujStatusu,
  unikalnyEmail,
  wazonDoZamowienia,
  wBramceTestowej,
  wpiszDane,
  wybierzDostaweIPlatnosc,
  wyslijFormularz,
  zamowienieZeStrony,
} from '../pomocnicze/zakupy'

/**
 * Konto klienta od rejestracji do drugiego zamówienia: rejestracja → wylogowanie → logowanie →
 * pusta lista zamówień → zamówienie z płatnością testową → zamówienie na liście konta →
 * adres z pierwszego zamówienia podpowiedziany w formularzu drugiego.
 * Każdy przebieg zakłada nowe konto (unikalny e-mail), więc test nie zależy od stanu bazy.
 */

/** Zalogowany klient z jednym opłaconym zamówieniem (płatność testowa); zostaje na potwierdzeniu. */
async function klientZOplaconymZamowieniem(page: Page, dane: DaneKlienta): Promise<Zamowienie> {
  await wazonDoZamowienia(page)
  await expect(await pole(page, 'email'), 'Formularz powinien podstawić e-mail konta').toHaveValue(
    dane.email,
  )
  await wpiszDane(page, { ...dane, email: undefined })
  await wybierzDostaweIPlatnosc(page, 'paczkomat', 'testowy')
  await wyslijFormularz(page)
  await wBramceTestowej(page, 'Zapłać')
  const zamowienie = await zamowienieZeStrony(page)
  await oczekujStatusu(page, /opłacon/i, '„opłacone”')
  return zamowienie
}

test('konto klienta: rejestracja, logowanie, zamówienie na liście i adres przy drugim zamówieniu', async ({
  page,
}) => {
  const email = unikalnyEmail('konto')
  const haslo = noweHaslo()
  const dane = daneKlienta(email)

  await zarejestruj(page, email, haslo)
  await wyloguj(page)
  await zaloguj(page, email, haslo)

  await wejdz(page, '/konto/zamowienia')
  await expect(page.getByText('Nie masz jeszcze żadnych zamówień.')).toBeVisible()

  // Pierwsze zamówienie: e-mail podstawia konto, resztę wpisuje klient.
  const zamowienie = await klientZOplaconymZamowieniem(page, dane)

  // Witryna odkłada zamówiony koszyk w tle (PorzadekKoszyka: nowy koszyk, potem ponowne wczytanie
  // klienta). Czekamy, aż sieć ucichnie — dodanie produktu w trakcie gubi go (błąd opisany
  // w teście „wyścig odkładania koszyka” niżej).
  await page.goto('/konto/zamowienia', { waitUntil: 'networkidle' })
  const wiersz = page.getByRole('listitem').filter({ hasText: `Zamówienie ${zamowienie.numer}` })
  await expect(
    wiersz,
    `Lista zamówień konta powinna mieć zamówienie ${zamowienie.numer}`,
  ).toHaveCount(1)
  await expect(wiersz).toContainText(/Opłacone/)

  // Drugie zamówienie: formularz podpowiada adres zapisany przy pierwszym.
  await wazonDoZamowienia(page)
  for (const [nazwa, wartosc] of Object.entries(dane)) {
    await expect(await pole(page, nazwa), `Pole ${nazwa} przy drugim zamówieniu`).toHaveValue(
      wartosc,
    )
  }
})

/**
 * Był błąd sklepu (wyścig odkładania koszyka): zalogowany klient po opłaconym zamówieniu wchodzi na
 * produkt i od razu klika „Dodaj do koszyka”. Wtyczka trzymała jeszcze koszyk zamówiony (witryna
 * czekała na wczytanie sesji, zanim go odłożyła), więc produkt trafiał do niego; zaraz potem
 * `PorzadekKoszyka` przechodził na nowy, pusty koszyk i produkt znikał (licznik 0, bez komunikatu).
 * Teraz dodanie czeka na odłożenie koszyka (`usePoczekajNaKoszyk`), a serwer nie zmienia pozycji
 * koszyka zamówionego. Oczekiwane: licznik 1 i produkt w szufladzie.
 * Przed naprawą test padał w 4 z 5 przebiegów; po naprawie powtarzaj go kilka razy
 * (`--repeat-each=3` na świeżym serwerze — limit 5 rejestracji na godzinę z jednego IP).
 */
test('wyścig odkładania koszyka: produkt dodany zaraz po zamówieniu zostaje w koszyku', async ({
  page,
}) => {
  const email = unikalnyEmail('wyscig')
  await zarejestruj(page, email, noweHaslo())
  await klientZOplaconymZamowieniem(page, daneKlienta(email))

  // Bez czekania na ucichnięcie sieci: klient dodaje produkt, gdy witryna jeszcze odkłada koszyk.
  await dodajWazon(page)
  // Licznik bywa przez chwilę 1, zanim wczytanie klienta podmieni koszyk na pusty.
  await page.waitForLoadState('networkidle')
  await expect(tid(page, 'koszyk-licznik').first(), 'Licznik po ucichnięciu sieci').toHaveText(
    /\b1\b/,
  )
})
