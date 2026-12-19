import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

import { PRODUKT_WZORCOWY, TRASY, tid, wejdz, wymagaj } from './pomocnicze/kontrakt'
import { zapewnijDanePrzelewu } from './pomocnicze/danePrzelewu'
import { dodajWazonDoKoszyka } from './pomocnicze/koszyk'

/**
 * B4: dostępność. axe-core z regułami WCAG 2.0/2.1/2.2 A i AA; bramka liczy tylko usterki
 * o wadze `serious` i `critical` (próg z docs/BRAMKI.md: 0).
 */
const TAGI_WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const MAKS_TABULATOROW = 80

async function sprawdzAxe(page: Page, nazwa: string): Promise<void> {
  const wynik = await new AxeBuilder({ page }).withTags(TAGI_WCAG).analyze()
  const powazne = wynik.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  const opis = powazne
    .map((v) => {
      const miejsca = v.nodes
        .slice(0, 5)
        .map((n) => `      ${n.target.join(' ')}`)
        .join('\n')
      return `  [${v.impact}] ${v.id}: ${v.help} (${v.nodes.length} el.)\n${miejsca}`
    })
    .join('\n')
  expect(
    powazne.length,
    `axe na „${nazwa}”: ${powazne.length} usterek serious/critical\n${opis}`,
  ).toBe(0)
}

/** Wciska Tab, aż fokus trafi na element spełniający warunek; zwraca false po MAKS_TABULATOROW. */
async function tabulujDo(page: Page, warunek: string): Promise<boolean> {
  for (let i = 0; i < MAKS_TABULATOROW; i += 1) {
    await page.keyboard.press('Tab')
    const trafiony = await page.evaluate(
      (w) => document.activeElement?.matches(w) ?? false,
      warunek,
    )
    if (trafiony) return true
  }
  return false
}

async function widocznyFokus(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const el = document.activeElement
    if (!el) return false
    const s = getComputedStyle(el)
    const obrys = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0
    return obrys || s.boxShadow !== 'none'
  })
}

test.describe('B4: dostępność (axe, serious + critical = 0)', () => {
  // Build produkcyjny nie ma płatności testowej: formularz zamówienia pojawia się tylko z przelewem.
  let przywroc: () => Promise<void> = async () => {}
  test.beforeAll(async () => {
    przywroc = await zapewnijDanePrzelewu()
  })
  test.afterAll(async () => {
    await przywroc()
  })

  for (const [nazwa, sciezka] of [
    ['strona główna', TRASY.glowna],
    ['katalog', TRASY.sklep],
    ['produkt', TRASY.produkt(PRODUKT_WZORCOWY.slug)],
  ] as const) {
    test(`axe: ${nazwa} (${sciezka})`, async ({ page }) => {
      await wejdz(page, sciezka)
      await page.waitForLoadState('load')
      await sprawdzAxe(page, nazwa)
    })
  }

  test('axe: otwarta szuflada koszyka', async ({ page }) => {
    await dodajWazonDoKoszyka(page)
    await sprawdzAxe(page, 'szuflada koszyka')
  })

  test('axe: formularz zamówienia (/zamowienie z produktem w koszyku)', async ({ page }) => {
    await dodajWazonDoKoszyka(page)
    await (await wymagaj(page, 'do-zamowienia')).click()
    await expect(page).toHaveURL(/\/zamowienie(\?|$)/)
    await expect(
      page.locator('[name="email"]').first(),
      'Brak pola name="email" na /zamowienie',
    ).toBeVisible()
    await sprawdzAxe(page, 'zamówienie')
  })

  test('klawiatura: wybór koloru i dodanie do koszyka bez myszy', async ({ page }) => {
    await wejdz(page, TRASY.produkt(PRODUKT_WZORCOWY.slug))
    await wymagaj(page, 'probka-koloru')
    const probkaInna = `[data-testid="probka-koloru"][aria-label="${PRODUKT_WZORCOWY.kolorInny}"]`

    expect(
      await tabulujDo(page, probkaInna),
      `Tabulatorem nie da się dojść do próbki „${PRODUKT_WZORCOWY.kolorInny}” w ${MAKS_TABULATOROW} krokach`,
    ).toBe(true)
    expect(
      await widocznyFokus(page),
      'Próbka koloru z fokusem nie ma widocznego obrysu (outline/box-shadow)',
    ).toBe(true)
    await page.keyboard.press('Enter')
    await expect(
      page.locator(probkaInna),
      'Enter na próbce koloru powinien ustawić aria-pressed="true"',
    ).toHaveAttribute('aria-pressed', 'true')

    expect(
      await tabulujDo(page, '[data-testid="dodaj-do-koszyka"]'),
      'Tabulatorem nie da się dojść do przycisku dodaj-do-koszyka',
    ).toBe(true)
    expect(
      await widocznyFokus(page),
      'Przycisk dodaj-do-koszyka z fokusem nie ma widocznego obrysu',
    ).toBe(true)
    await page.keyboard.press('Enter')
    await expect(
      tid(page, 'koszyk-licznik').first(),
      'Po Enter na dodaj-do-koszyka licznik koszyka powinien pokazać 1',
    ).toHaveText(/\b1\b/)
  })
})
