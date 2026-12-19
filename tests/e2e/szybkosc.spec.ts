import { expect, test, type Browser, type TestInfo } from '@playwright/test'

import { PRODUKT_WZORCOWY, TRASY } from './pomocnicze/kontrakt'

/**
 * B5: szybkość na buildzie produkcyjnym (progi z docs/BRAMKI.md: LCP < 2,5 s, CLS < 0,1).
 *
 * Warunki pomiaru (zbliżone do mobilnego profilu Lighthouse, ale throttling jest „prawdziwy”,
 * nakładany przez DevTools, więc wynik jest raczej ostrzejszy niż w Lighthouse):
 * - telefon 375×812, DPR 2, dotyk, systemowy Chrome (projekt B5 w playwright.config.ts);
 * - sieć: opóźnienie 150 ms, pobieranie 1,6 Mb/s, wysyłanie 750 kb/s; pamięć podręczna wyłączona;
 * - procesor spowolniony 4×;
 * - każda strona mierzona POMIARY razy, za każdym razem w nowym kontekście (zimny start), wynik = mediana;
 * - LCP i CLS z PerformanceObserver (buffered), CLS liczony oknami sesji jak w web-vitals
 *   (przerwa < 1 s, okno ≤ 5 s); odczyt 3 s po zdarzeniu load, bez żadnej interakcji.
 */
const PROG_LCP_MS = 2500
const PROG_CLS = 0.1
const POMIARY = 3
const CZEKANIE_PO_LOAD_MS = 3000

const SIEC = {
  offline: false,
  latency: 150,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
}
const SPOWOLNIENIE_CPU = 4

const SKRYPT_POMIARU = () => {
  const wv = { lcp: 0, cls: 0, lcpElement: '' }
  ;(window as unknown as { __wv: typeof wv }).__wv = wv
  new PerformanceObserver((lista) => {
    for (const wpis of lista.getEntries() as (PerformanceEntry & { element?: Element })[]) {
      wv.lcp = wpis.startTime
      const el = wpis.element
      wv.lcpElement = el
        ? `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${el.getAttribute('data-testid') ? `[data-testid=${el.getAttribute('data-testid')}]` : ''}`
        : ''
    }
  }).observe({ type: 'largest-contentful-paint', buffered: true })
  let okno = 0
  let poczatek = 0
  let ostatni = 0
  new PerformanceObserver((lista) => {
    for (const wpis of lista.getEntries() as (PerformanceEntry & {
      value: number
      hadRecentInput: boolean
    })[]) {
      if (wpis.hadRecentInput) continue
      if (okno > 0 && wpis.startTime - ostatni < 1000 && wpis.startTime - poczatek < 5000)
        okno += wpis.value
      else {
        okno = wpis.value
        poczatek = wpis.startTime
      }
      ostatni = wpis.startTime
      wv.cls = Math.max(wv.cls, okno)
    }
  }).observe({ type: 'layout-shift', buffered: true })
}

interface Pomiar {
  lcp: number
  cls: number
  lcpElement: string
}

const mediana = (liczby: number[]) =>
  [...liczby].sort((a, b) => a - b)[Math.floor(liczby.length / 2)]

async function zmierz(browser: Browser, info: TestInfo, sciezka: string): Promise<Pomiar> {
  const { viewport, deviceScaleFactor, isMobile, hasTouch, userAgent, locale, baseURL } =
    info.project.use
  const kontekst = await browser.newContext({
    viewport,
    deviceScaleFactor,
    isMobile,
    hasTouch,
    userAgent,
    locale,
    baseURL,
  })
  try {
    const page = await kontekst.newPage()
    const cdp = await kontekst.newCDPSession(page)
    await cdp.send('Network.enable')
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
    await cdp.send('Network.emulateNetworkConditions', SIEC)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: SPOWOLNIENIE_CPU })
    await page.addInitScript(SKRYPT_POMIARU)
    const odpowiedz = await page.goto(sciezka, { waitUntil: 'load', timeout: 60_000 })
    expect(odpowiedz?.status() ?? 0, `${sciezka} zwraca HTTP ${odpowiedz?.status()}`).toBeLessThan(
      400,
    )
    await page.waitForTimeout(CZEKANIE_PO_LOAD_MS)
    return await page.evaluate(() => (window as unknown as { __wv: Pomiar }).__wv)
  } finally {
    await kontekst.close()
  }
}

test.describe('B5: szybkość (build produkcyjny, telefon)', () => {
  test.beforeEach(() => {
    expect(
      process.env.E2E_TRYB,
      'B5 mierzy tylko build produkcyjny. Uruchom przez `corepack pnpm bramki` albo po `corepack pnpm build && corepack pnpm start` ustaw E2E_TRYB=produkcja.',
    ).toBe('produkcja')
  })

  for (const [nazwa, sciezka] of [
    ['strona główna', TRASY.glowna],
    ['produkt', TRASY.produkt(PRODUKT_WZORCOWY.slug)],
  ] as const) {
    test(`LCP < 2,5 s i CLS < 0,1: ${nazwa} (${sciezka})`, async ({ browser }, info) => {
      test.setTimeout(POMIARY * 90_000)
      const pomiary: Pomiar[] = []
      for (let i = 0; i < POMIARY; i += 1) pomiary.push(await zmierz(browser, info, sciezka))

      const lcp = mediana(pomiary.map((p) => p.lcp))
      const cls = mediana(pomiary.map((p) => p.cls))
      const opis = pomiary
        .map(
          (p, i) =>
            `#${i + 1}: LCP ${Math.round(p.lcp)} ms (${p.lcpElement || '?'}), CLS ${p.cls.toFixed(3)}`,
        )
        .join('; ')
      await info.attach('pomiary.json', {
        body: JSON.stringify({ sciezka, lcp, cls, pomiary }, null, 2),
        contentType: 'application/json',
      })

      expect(lcp, `${nazwa}: brak wpisu LCP (strona nic nie namalowała?). ${opis}`).toBeGreaterThan(
        0,
      )
      expect(
        lcp,
        `${nazwa}: mediana LCP ${Math.round(lcp)} ms ≥ ${PROG_LCP_MS} ms. ${opis}`,
      ).toBeLessThan(PROG_LCP_MS)
      expect(cls, `${nazwa}: mediana CLS ${cls.toFixed(3)} ≥ ${PROG_CLS}. ${opis}`).toBeLessThan(
        PROG_CLS,
      )
    })
  }
})
