import { expect, test, type Page } from '@playwright/test'

import { PRODUKT_WZORCOWY, TRASY, wejdz, wymagaj } from './pomocnicze/kontrakt'
import { zapewnijDanePrzelewu } from './pomocnicze/danePrzelewu'
import { dodajWazonDoKoszyka } from './pomocnicze/koszyk'

/**
 * B6: układ. Na szerokościach 375 / 768 / 1440 px żadna strona nie przewija się w poziomie,
 * a konsola i sieć są czyste. Wyjątki wpisujemy jawnie poniżej, z powodem.
 */
const SZEROKOSCI = [375, 768, 1440] as const
const WYSOKOSC = 900

/** Świadomie dopuszczone zdarzenia. Każdy wpis musi mieć powód. */
const DOZWOLONE: { wzor: RegExp; powod: string }[] = [
  {
    wzor: /net::ERR_ABORTED.*[?&]_rsc=/,
    powod: 'Next przerywa wstępne pobieranie RSC, gdy użytkownik przechodzi dalej',
  },
  {
    wzor: /\/_next\/webpack-hmr|\/__nextjs_|turbopack-hmr/,
    powod: 'kanał przeładowania serwera dev (nie występuje w buildzie)',
  },
]

const dozwolone = (tekst: string) => DOZWOLONE.some(({ wzor }) => wzor.test(tekst))

function sluchajBledow(page: Page): string[] {
  const bledy: string[] = []
  const dodaj = (tekst: string) => {
    if (!dozwolone(tekst)) bledy.push(tekst)
  }
  page.on('console', (w) => {
    if (w.type() === 'error')
      dodaj(`konsola: ${w.text()} (${w.location().url}:${w.location().lineNumber})`)
  })
  page.on('pageerror', (e) => dodaj(`wyjątek strony: ${e.message}`))
  page.on('requestfailed', (r) =>
    dodaj(`nieudane żądanie: ${r.method()} ${r.url()} — ${r.failure()?.errorText ?? '?'}`),
  )
  page.on('response', (r) => {
    if (r.status() >= 400) dodaj(`HTTP ${r.status()}: ${r.request().method()} ${r.url()}`)
  })
  return bledy
}

/** Szerokość przewijania i lista elementów wystających poza ekran. */
async function zmierzPrzewijanie(page: Page) {
  return page.evaluate(() => {
    const szerokosc = document.documentElement.clientWidth
    const wystajace = [...document.querySelectorAll<HTMLElement>('body *')]
      .filter((el) => {
        const r = el.getBoundingClientRect()
        return r.width > 0 && r.right > szerokosc + 1
      })
      .slice(0, 6)
      .map((el) => {
        const id = el.id ? `#${el.id}` : ''
        const klasa =
          typeof el.className === 'string' && el.className
            ? `.${el.className.trim().split(/\s+/).slice(0, 3).join('.')}`
            : ''
        const testid = el.dataset.testid ? `[data-testid=${el.dataset.testid}]` : ''
        return `${el.tagName.toLowerCase()}${id}${testid}${klasa} (prawa krawędź ${Math.round(el.getBoundingClientRect().right)} px)`
      })
    return { scrollWidth: document.documentElement.scrollWidth, szerokosc, wystajace }
  })
}

const STRONY: { nazwa: string; przygotuj: (page: Page) => Promise<void> }[] = [
  { nazwa: 'strona główna', przygotuj: (page) => wejdz(page, TRASY.glowna) },
  { nazwa: 'katalog', przygotuj: (page) => wejdz(page, TRASY.sklep) },
  { nazwa: 'produkt', przygotuj: (page) => wejdz(page, TRASY.produkt(PRODUKT_WZORCOWY.slug)) },
  { nazwa: 'szuflada koszyka', przygotuj: async (page) => void (await dodajWazonDoKoszyka(page)) },
  {
    nazwa: 'zamówienie',
    przygotuj: async (page) => {
      await dodajWazonDoKoszyka(page)
      await (await wymagaj(page, 'do-zamowienia')).click()
      await expect(page).toHaveURL(/\/zamowienie(\?|$)/)
    },
  },
]

test.describe('B6: układ i czysta konsola', () => {
  // Build produkcyjny nie ma płatności testowej: formularz zamówienia pojawia się tylko z przelewem.
  let przywroc: () => Promise<void> = async () => {}
  test.beforeAll(async () => {
    przywroc = await zapewnijDanePrzelewu()
  })
  test.afterAll(async () => {
    await przywroc()
  })

  for (const szerokosc of SZEROKOSCI) {
    for (const strona of STRONY) {
      test(`${strona.nazwa} @ ${szerokosc}px`, async ({ page }) => {
        await page.setViewportSize({ width: szerokosc, height: WYSOKOSC })
        const bledy = sluchajBledow(page)
        await strona.przygotuj(page)
        await page.waitForLoadState('load')
        await page.waitForTimeout(500)

        const pomiar = await zmierzPrzewijanie(page)
        expect(
          pomiar.scrollWidth,
          `Poziome przewijanie na „${strona.nazwa}” przy ${szerokosc}px: szerokość dokumentu ${pomiar.scrollWidth} > ${pomiar.szerokosc}.\n` +
            `Wystające elementy:\n  ${pomiar.wystajace.join('\n  ') || '(nie znaleziono pojedynczego winowajcy)'}`,
        ).toBeLessThanOrEqual(pomiar.szerokosc)
        expect(
          bledy,
          `Błędy konsoli lub sieci na „${strona.nazwa}” przy ${szerokosc}px:\n  ${bledy.join('\n  ')}`,
        ).toEqual([])
      })
    }
  }
})
