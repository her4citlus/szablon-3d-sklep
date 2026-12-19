import { randomUUID } from 'node:crypto'

import { expect, type Page } from '@playwright/test'

import {
  DOSTAWY,
  PRODUKT_WZORCOWY,
  TRASY,
  oczekujKwoty,
  pole,
  tid,
  wejdz,
  wybierz,
  wymagaj,
} from './kontrakt'
import { otworzSzuflade } from './koszyk'

/**
 * Ścieżka zakupu dla testów dodatkowych (konto, błędy formularza, powrót z płatności, panel).
 * Ten sam kontrakt co B2 (`docs/TESTY.md`), ale bez sprawdzania katalogu — to robi już B2.
 */

export type Platnosc = 'testowy' | 'przelew'

export interface Zamowienie {
  id: string
  token: string
  numer: string
  /** Adres strony zamówienia z tokenem (ścieżka i parametry). */
  adres: string
}

export interface DaneKlienta {
  email: string
  imie: string
  nazwisko: string
  telefon: string
  ulica: string
  kodPocztowy: string
  miasto: string
}

/** Unikalny adres w domenie example.com: limit zamówień na e-mail i dane innych testów nie przeszkadzają. */
export const unikalnyEmail = (przedrostek: string): string =>
  `${przedrostek}-${Date.now()}-${randomUUID().slice(0, 8)}@example.com`

/** Hasło spełniające politykę sklepu (min. 10 znaków, nie e-mail, nie z listy popularnych). */
export const noweHaslo = (): string => `Wydruk-${randomUUID()}`

export const daneKlienta = (email: string): DaneKlienta => ({
  email,
  imie: 'Ala',
  nazwisko: 'Testowa',
  telefon: '600100200',
  ulica: 'Długa 1/2',
  kodPocztowy: '30-001',
  miasto: 'Kraków',
})

export const WZOR_BRAMKI_TESTOWEJ = /\/api\/platnosci\/testowy\/bramka/
const WZOR_POTWIERDZENIA = /\/zamowienie\/[^/?#]+\?(.*&)?token=[^&#]+/

/**
 * Formularz przyjmuje wysyłkę dopiero po hydratacji i wczytaniu koszyka (docs/TESTY.md, B2):
 * znika „Wczytuję koszyk…”, a przycisk nie ma `disabled` ani `aria-disabled`.
 */
export async function czekajNaGotowyFormularz(page: Page): Promise<void> {
  await expect(
    page.getByText('Wczytuję koszyk…'),
    'Koszyk na /zamowienie nadal się wczytuje',
  ).toHaveCount(0)
  const przycisk = await wymagaj(page, 'zloz-zamowienie')
  await expect(
    przycisk,
    'Przycisk zloz-zamowienie nadal ma disabled (brak hydratacji?)',
  ).toBeEnabled()
  await expect(
    przycisk,
    'Przycisk zloz-zamowienie ma aria-disabled przed wysłaniem',
  ).not.toHaveAttribute('aria-disabled', /.*/)
}

/**
 * Czeka, aż React podepnie obsługę zdarzeń pod element (hydratacja). Strona produktu nie ma
 * własnego sygnału gotowości, a kliknięcie próbki przed hydratacją przepada bez śladu
 * (serwer dev kompiluje i wczytuje skrypty wolniej niż test klika). Własności `__reactProps…`
 * React dopisuje do węzła DOM dopiero przy hydratacji.
 */
export async function czekajNaHydratacje(page: Page, id: string): Promise<void> {
  await page.waitForFunction(
    (selektor) => {
      const element = document.querySelector(selektor)
      return element !== null && Object.keys(element).some((k) => k.startsWith('__reactProps'))
    },
    `[data-testid="${id}"]`,
    { timeout: 30_000 },
  )
}

/**
 * Wazon Spirala (Szałwia, 24 cm) do koszyka; zostawia otwartą szufladę. Ta sama ścieżka co
 * `dodajWazonDoKoszyka` z B2, ale klika dopiero po hydratacji strony produktu.
 */
export async function dodajWazon(page: Page): Promise<number> {
  await wejdz(page, TRASY.produkt(PRODUKT_WZORCOWY.slug))
  await czekajNaHydratacje(page, 'probka-koloru')
  const cena = await wymagaj(page, 'cena-produktu')
  await oczekujKwoty(cena, PRODUKT_WZORCOWY.cenaGrosze, 'Cena bazowa Wazonu Spirala')

  const probka = tid(page, 'probka-koloru').and(
    page.getByRole('button', { name: PRODUKT_WZORCOWY.kolorInny, exact: true }),
  )
  await wybierz(probka, `Próbka koloru ${PRODUKT_WZORCOWY.kolorInny}`)
  const rozmiar = tid(page, 'wybor-rozmiaru').filter({ hasText: PRODUKT_WZORCOWY.rozmiarWiekszy })
  await wybierz(rozmiar, `Rozmiar ${PRODUKT_WZORCOWY.rozmiarWiekszy}`)
  const oczekiwana = PRODUKT_WZORCOWY.cenaGrosze + PRODUKT_WZORCOWY.doplataRozmiaruGrosze
  await oczekujKwoty(
    cena,
    oczekiwana,
    `Cena po wyborze rozmiaru ${PRODUKT_WZORCOWY.rozmiarWiekszy}`,
  )

  await (await wymagaj(page, 'dodaj-do-koszyka')).click()
  await expect(
    tid(page, 'koszyk-licznik').first(),
    'Licznik koszyka po dodaniu jednej sztuki',
  ).toHaveText(/\b1\b/)
  await otworzSzuflade(page)
  return oczekiwana
}

/** Wazon do koszyka i przejście szufladą do gotowego formularza `/zamowienie`. */
export async function wazonDoZamowienia(page: Page): Promise<number> {
  const cena = await dodajWazon(page)
  await (await wymagaj(page, 'do-zamowienia')).click()
  await expect(page, 'Przycisk do-zamowienia powinien prowadzić do /zamowienie').toHaveURL(
    /\/zamowienie(\?|$)/,
  )
  await czekajNaGotowyFormularz(page)
  return cena
}

/** Wpisuje dane klienta do pól formularza zamówienia (po atrybucie `name`). */
export async function wpiszDane(page: Page, dane: Partial<DaneKlienta>): Promise<void> {
  for (const [nazwa, wartosc] of Object.entries(dane)) {
    if (wartosc !== undefined) await (await pole(page, nazwa)).fill(wartosc)
  }
}

/** Dostawa, płatność i zgoda na regulamin. */
export async function wybierzDostaweIPlatnosc(
  page: Page,
  dostawa: keyof typeof DOSTAWY,
  platnosc: Platnosc,
): Promise<void> {
  await page.locator(`input[name="dostawa"][value="${DOSTAWY[dostawa].klucz}"]`).check()
  if (dostawa === 'paczkomat') await (await pole(page, 'punktOdbioru')).fill('KRA01M')
  const radio = page.locator(`input[name="platnosc"][value="${platnosc}"]`)
  await expect(
    radio,
    `Brak płatności „${platnosc}” (testowy wymaga serwera dev z PLATNOSCI_TESTOWE=1)`,
  ).toBeAttached()
  await radio.check()
  await (await pole(page, 'zgodaRegulamin')).check()
}

/** Wysyła gotowy formularz. Przy płatności `testowy` kończy na udawanej bramce dostawcy. */
export async function wyslijFormularz(page: Page): Promise<void> {
  await czekajNaGotowyFormularz(page)
  await (await wymagaj(page, 'zloz-zamowienie')).click()
}

/** Odczytuje zamówienie ze strony potwierdzenia (`/zamowienie/[id]?token=…`). */
export async function zamowienieZeStrony(page: Page): Promise<Zamowienie> {
  await expect(page, 'Oczekiwano strony zamówienia /zamowienie/<id>?token=…').toHaveURL(
    WZOR_POTWIERDZENIA,
    {
      timeout: 45_000,
    },
  )
  const url = new URL(page.url())
  const numer = ((await (await wymagaj(page, 'numer-zamowienia')).textContent()) ?? '').trim()
  expect(numer, 'numer-zamowienia jest pusty').not.toBe('')
  const token = url.searchParams.get('token')!
  const id = url.pathname.split('/').pop()!
  return { id, token, numer, adres: `/zamowienie/${id}?token=${encodeURIComponent(token)}` }
}

/** Czeka na udawaną bramkę dostawcy `testowy` i klika w niej przycisk o podanej nazwie. */
export async function wBramceTestowej(
  page: Page,
  przycisk: 'Zapłać' | 'Odrzuć płatność',
): Promise<void> {
  await page.waitForURL((adres) => WZOR_BRAMKI_TESTOWEJ.test(adres.pathname), { timeout: 45_000 })
  await page.getByRole('button', { name: przycisk, exact: true }).click()
}

/**
 * Pełne zamówienie gościa albo zalogowanego klienta: wazon, dane, dostawa, płatność. Przy `testowy`
 * płaci w bramce. Zwraca zamówienie ze strony potwierdzenia.
 */
export async function zlozZamowienie(
  page: Page,
  dane: Partial<DaneKlienta>,
  dostawa: keyof typeof DOSTAWY,
  platnosc: Platnosc,
): Promise<Zamowienie> {
  await wazonDoZamowienia(page)
  await wpiszDane(page, dane)
  await wybierzDostaweIPlatnosc(page, dostawa, platnosc)
  await wyslijFormularz(page)
  if (platnosc === 'testowy') await wBramceTestowej(page, 'Zapłać')
  return zamowienieZeStrony(page)
}

/** Status przychodzi webhookiem, więc strona zamówienia jest odświeżana, aż pokaże oczekiwany stan. */
export async function oczekujStatusu(page: Page, wzor: RegExp, opis: string): Promise<void> {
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
