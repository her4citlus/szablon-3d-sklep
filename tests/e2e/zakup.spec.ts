import { expect, test, type Page } from '@playwright/test'

import {
  DOSTAWY,
  KOLEKCJA_ZAMOWIEN,
  PRODUKT_WZORCOWY,
  TRASY,
  oczekujKwoty,
  pole,
  tid,
  wejdz,
  wymagaj,
  zalogujAdmina,
} from './pomocnicze/kontrakt'
import { zapewnijDanePrzelewu } from './pomocnicze/danePrzelewu'
import { skonfigurujWazon, otworzSzuflade } from './pomocnicze/koszyk'

/**
 * B2: ścieżka zakupu. Uruchamiana w dwóch projektach: B2-telefon (375×812) i B2-ekran (1440×900).
 * Dostawca `testowy` działa tylko poza trybem produkcyjnym (docs/PLATNOSCI.md), dlatego bramki
 * puszczają B2 na serwerze deweloperskim.
 */

type Platnosc = 'testowy' | 'przelew'

interface Zamowienie {
  id: string
  token: string
  numer: string
}

const unikalnyEmail = (platnosc: Platnosc, projekt: string) =>
  `b2-${platnosc}-${projekt}-${Date.now()}@example.com`

async function przejdzZKataloguDoProduktu(page: Page): Promise<void> {
  await wejdz(page, TRASY.sklep)
  await wymagaj(page, 'kafel-produktu', 'katalog powinien pokazać produkty z seeda')
  const kafel = tid(page, 'kafel-produktu').filter({ hasText: PRODUKT_WZORCOWY.nazwa }).first()
  await expect(
    kafel,
    `Brak kafla data-testid="kafel-produktu" z nazwą „${PRODUKT_WZORCOWY.nazwa}” w /sklep`,
  ).toBeVisible()
  await kafel.click()
  await expect(page, 'Kafel produktu powinien prowadzić do /produkt/wazon-spirala').toHaveURL(
    new RegExp(`${TRASY.produkt(PRODUKT_WZORCOWY.slug)}(\\?|$)`),
  )
}

async function dodajIPrzejdzDoZamowienia(page: Page): Promise<number> {
  const cenaPozycji = await skonfigurujWazon(page)
  await (await wymagaj(page, 'dodaj-do-koszyka')).click()
  await expect(
    tid(page, 'koszyk-licznik').first(),
    'Licznik koszyka po dodaniu jednej sztuki',
  ).toHaveText(/\b1\b/)
  await otworzSzuflade(page)

  const pozycje = tid(page, 'koszyk-pozycja')
  await expect(
    pozycje,
    'Szuflada powinna mieć dokładnie jedną pozycję (koszyk-pozycja)',
  ).toHaveCount(1)
  for (const tekst of [
    PRODUKT_WZORCOWY.nazwa,
    PRODUKT_WZORCOWY.kolorInny,
    PRODUKT_WZORCOWY.rozmiarWiekszy,
  ]) {
    await expect(pozycje.first(), `Pozycja w koszyku powinna zawierać „${tekst}”`).toContainText(
      tekst,
    )
  }
  await oczekujKwoty(await wymagaj(page, 'koszyk-suma'), cenaPozycji, 'Suma w szufladzie koszyka')

  await (await wymagaj(page, 'do-zamowienia')).click()
  await expect(page, 'Przycisk do-zamowienia powinien prowadzić do /zamowienie').toHaveURL(
    /\/zamowienie(\?|$)/,
  )
  return cenaPozycji
}

async function wypelnijFormularz(
  page: Page,
  email: string,
  dostawa: keyof typeof DOSTAWY,
  platnosc: Platnosc,
) {
  const dane: Record<string, string> = {
    email,
    imie: 'Ala',
    nazwisko: 'Testowa',
    telefon: '600100200',
    ulica: 'Długa 1/2',
    kodPocztowy: '30-001',
    miasto: 'Kraków',
  }
  for (const [nazwa, wartosc] of Object.entries(dane)) await (await pole(page, nazwa)).fill(wartosc)

  const radioDostawy = page.locator(`input[name="dostawa"][value="${DOSTAWY[dostawa].klucz}"]`)
  await expect(
    radioDostawy,
    `Brak opcji dostawy input[name="dostawa"][value="${DOSTAWY[dostawa].klucz}"]`,
  ).toBeAttached()
  await radioDostawy.check()
  if (dostawa === 'paczkomat') {
    await (await pole(page, 'punktOdbioru')).fill('KRA01M')
  }

  const radioPlatnosci = page.locator(`input[name="platnosc"][value="${platnosc}"]`)
  await expect(
    radioPlatnosci,
    `Brak opcji płatności input[name="platnosc"][value="${platnosc}"]` +
      (platnosc === 'testowy'
        ? ' (dostawca testowy jest wyłączony w trybie produkcyjnym — B2 wymaga serwera dev)'
        : ''),
  ).toBeAttached()
  await radioPlatnosci.check()

  await (await pole(page, 'uwagi')).fill('Zamówienie z testu B2')
  await (await pole(page, 'zgodaRegulamin')).check()
}

const WZOR_BRAMKI_TESTOWEJ = /\/api\/platnosci\/testowy\/bramka/
const WZOR_POTWIERDZENIA = /\/zamowienie\/[^/?#]+\?/

/**
 * Dostawca `testowy` prowadzi przez udawaną bramkę (src/platnosci/bramkaTestowa.ts): klient klika
 * tam „Zapłać” i dopiero wtedy wraca na potwierdzenie. Przy przelewie tego kroku nie ma.
 * Gdy strona nie dojdzie ani do bramki, ani do potwierdzenia, błąd zgłasza asercja adresu niżej.
 */
async function zaplacWBramceTestowej(page: Page): Promise<void> {
  await page
    .waitForURL((adres) => WZOR_BRAMKI_TESTOWEJ.test(adres.pathname) || WZOR_POTWIERDZENIA.test(adres.href), {
      timeout: 45_000,
    })
    .catch(() => undefined)
  if (!WZOR_BRAMKI_TESTOWEJ.test(new URL(page.url()).pathname)) return
  await page.getByRole('button', { name: 'Zapłać', exact: true }).click()
}

/**
 * Przycisk wysyłki przyjmuje kliknięcie dopiero po hydratacji (`disabled` do tego czasu) i po
 * wczytaniu koszyka; kliknięcie wcześniej byłoby zgubione albo wysłałoby formularz bez Reacta.
 */
async function czekajNaGotowyFormularz(page: Page): Promise<void> {
  await expect(page.getByText('Wczytuję koszyk…'), 'Koszyk na /zamowienie nadal się wczytuje').toHaveCount(0)
  const przycisk = await wymagaj(page, 'zloz-zamowienie')
  await expect(przycisk, 'Przycisk zloz-zamowienie nadal ma disabled (brak hydratacji?)').toBeEnabled()
  await expect(przycisk, 'Przycisk zloz-zamowienie ma aria-disabled przed wysłaniem').not.toHaveAttribute(
    'aria-disabled',
    /.*/,
  )
}

async function zlozZamowienie(page: Page): Promise<Zamowienie> {
  await czekajNaGotowyFormularz(page)
  await (await wymagaj(page, 'zloz-zamowienie')).click()
  await zaplacWBramceTestowej(page)
  await expect(page, 'Po złożeniu zamówienia oczekiwano adresu /zamowienie/<id>?token=…').toHaveURL(
    /\/zamowienie\/[^/?#]+\?(.*&)?token=[^&#]+/,
    { timeout: 45_000 },
  )
  const adres = new URL(page.url())
  const numer = ((await (await wymagaj(page, 'numer-zamowienia')).textContent()) ?? '').trim()
  expect(numer, 'numer-zamowienia jest pusty').not.toBe('')
  return { id: adres.pathname.split('/').pop()!, token: adres.searchParams.get('token')!, numer }
}

/** Status może zmienić się dopiero po webhooku, więc odświeżamy stronę potwierdzenia. */
async function oczekujStatusu(page: Page, wzor: RegExp, opis: string): Promise<void> {
  await expect
    .poll(
      async () => {
        const status = tid(page, 'status-zamowienia').first()
        if (!(await status.isVisible())) {
          await page.reload({ waitUntil: 'domcontentloaded' })
          return '(brak data-testid="status-zamowienia")'
        }
        const tekst = (await status.textContent())?.trim() ?? ''
        if (!wzor.test(tekst)) await page.reload({ waitUntil: 'domcontentloaded' })
        return tekst
      },
      {
        message: `status-zamowienia: oczekiwano ${opis}`,
        timeout: 30_000,
        intervals: [1_000, 2_000, 3_000],
      },
    )
    .toMatch(wzor)
}

async function sprawdzWPanelu(page: Page, zamowienie: Zamowienie, email: string): Promise<void> {
  await zalogujAdmina(page)
  // Payload z ustawionym `csrf` (audyt) przyjmuje ciasteczko sesji tylko od przeglądarki: z nagłówkiem
  // Origin albo Sec-Fetch-Site. `page.request` nie wysyła żadnego z nich, więc bez tego nagłówka
  // administrator wygląda dla API jak niezalogowany i dostaje 403.
  const odpowiedz = await page.request.get(`/api/${KOLEKCJA_ZAMOWIEN}/${zamowienie.id}?depth=0`, {
    headers: { 'Sec-Fetch-Site': 'same-origin' },
  })
  expect(
    odpowiedz.status(),
    `Panel: GET /api/${KOLEKCJA_ZAMOWIEN}/${zamowienie.id} jako admin`,
  ).toBe(200)
  const dokument = JSON.stringify(await odpowiedz.json())
  expect(dokument, 'Zamówienie w bazie powinno mieć e-mail klienta z formularza').toContain(email)

  await wejdz(page, `/admin/collections/${KOLEKCJA_ZAMOWIEN}/${zamowienie.id}`)
  await expect(
    page.locator('form').first(),
    'Widok zamówienia w panelu nie wczytał formularza dokumentu',
  ).toBeVisible({
    timeout: 30_000,
  })
  await expect(
    page.getByText(/nie znaleziono|not found/i),
    'Panel pokazuje „nie znaleziono” dla zamówienia',
  ).toHaveCount(0)
}

test.describe('B2: ścieżka zakupu', () => {
  // Przelew jest w formularzu tylko z danymi do wpłaty; zasiew ich nie wpisuje (docs/TESTY.md).
  let przywroc: () => Promise<void> = async () => {}
  test.beforeAll(async () => {
    przywroc = await zapewnijDanePrzelewu()
  })
  test.afterAll(async () => {
    await przywroc()
  })

  test('dostawca testowy: od katalogu do opłaconego zamówienia widocznego w panelu', async ({
    page,
  }, info) => {
    const email = unikalnyEmail('testowy', info.project.name)
    await przejdzZKataloguDoProduktu(page)
    const cenaPozycji = await dodajIPrzejdzDoZamowienia(page)
    await wypelnijFormularz(page, email, 'paczkomat', 'testowy')
    await oczekujKwoty(
      await wymagaj(page, 'zamowienie-suma'),
      cenaPozycji + DOSTAWY.paczkomat.cenaGrosze,
      'Suma zamówienia z paczkomatem',
    )

    const zamowienie = await zlozZamowienie(page)
    await oczekujStatusu(page, /opłacon/i, '„opłacone”')
    await sprawdzWPanelu(page, zamowienie, email)
  })

  test('przerwana płatność: powrót bez płacenia → „Zapłać teraz” → opłacone', async ({
    page,
  }, info) => {
    const email = unikalnyEmail('testowy', `${info.project.name}-ponownie`)
    await przejdzZKataloguDoProduktu(page)
    await dodajIPrzejdzDoZamowienia(page)
    await wypelnijFormularz(page, email, 'paczkomat', 'testowy')
    await czekajNaGotowyFormularz(page)
    await (await wymagaj(page, 'zloz-zamowienie')).click()

    // Udawana bramka ma „Wróć do sklepu bez płacenia” — jak przycisk powrotu u operatora.
    await page.waitForURL((adres) => WZOR_BRAMKI_TESTOWEJ.test(adres.pathname), { timeout: 45_000 })
    await page.getByRole('link', { name: 'Wróć do sklepu bez płacenia' }).click()
    await expect(page, 'Powrót z bramki bez płacenia: strona zamówienia z anulowano=1').toHaveURL(
      /\/zamowienie\/[^/?#]+\?(.*&)?anulowano=1/,
    )
    await expect(tid(page, 'status-zamowienia').first()).toHaveText(/czeka na płatność/i)
    const adresZamowienia = new URL(page.url())

    await (await wymagaj(page, 'zaplac-teraz', 'przycisk ponownej płatności')).click()
    await page.waitForURL((adres) => WZOR_BRAMKI_TESTOWEJ.test(adres.pathname), { timeout: 45_000 })
    await page.getByRole('button', { name: 'Zapłać', exact: true }).click()
    await expect(page, 'Po zapłacie powrót na stronę tego samego zamówienia').toHaveURL(
      new RegExp(`${adresZamowienia.pathname}\\?`),
      { timeout: 45_000 },
    )
    await oczekujStatusu(page, /opłacon/i, '„opłacone” po ponownej płatności')
  })

  test('przelew: instrukcja przelewu i status „czeka na płatność”', async ({ page }, info) => {
    const email = unikalnyEmail('przelew', info.project.name)
    await przejdzZKataloguDoProduktu(page)
    const cenaPozycji = await dodajIPrzejdzDoZamowienia(page)
    await wypelnijFormularz(page, email, 'kurier', 'przelew')
    const suma = cenaPozycji + DOSTAWY.kurier.cenaGrosze
    await oczekujKwoty(await wymagaj(page, 'zamowienie-suma'), suma, 'Suma zamówienia z kurierem')

    const zamowienie = await zlozZamowienie(page)
    await oczekujStatusu(page, /czeka na płatność/i, '„czeka na płatność”')
    const instrukcja = await wymagaj(page, 'instrukcja-przelewu')
    await oczekujKwoty(instrukcja, suma, 'Kwota w instrukcji przelewu')
    await expect(instrukcja, 'Tytuł przelewu powinien zawierać numer zamówienia').toContainText(
      zamowienie.numer,
    )
  })
})
