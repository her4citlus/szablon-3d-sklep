import { randomUUID } from 'node:crypto'

import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

import { podpiszHmac } from '@/platnosci/podpis'

import { apiAdmina } from '../pomocnicze/administrator'
import { wejdz } from '../pomocnicze/kontrakt'
import { kliknijPoHydratacji, kontekstAdmina } from '../pomocnicze/panel'
import {
  WZOR_BRAMKI_TESTOWEJ,
  daneKlienta,
  wazonDoZamowienia,
  wpiszDane,
  wybierzDostaweIPlatnosc,
  wyslijFormularz,
} from '../pomocnicze/zakupy'

/**
 * Lista zamówień z filtrem „Płatność do sprawdzenia” (sprawy płatności, pole join zamówienia):
 * wejście z pigułki nad listą i ze skrótu na pulpicie, potem okna „Filtry” i „Kolumny” — bez
 * żadnego wyjątku ani błędu w konsoli przeglądarki. Wcześniej adres skrótu niósł warunek
 * `where[...][sprawyPlatnosci.rozstrzygnieta]`, którego okno filtrów nie umiało odtworzyć
 * (`Cannot read properties of undefined (reading 'value')`).
 *
 * Sprawa powstaje tak jak w sklepie: dostawca `testowy` potwierdza płatność podpisanym webhookiem,
 * ale z inną kwotą niż w zamówieniu („kwota-niezgodna”, zamówienie zostaje nieopłacone).
 * Po teście sprawa jest rozstrzygnięta, a zamówienie anulowane — pulpit innych przebiegów jej
 * nie pokazuje.
 */

const SEKRET_TESTOWY = process.env.PLATNOSCI_TESTOWE_SEKRET?.trim() ?? ''
const PIGULKA_SPRAW = 'Płatność do sprawdzenia'
const SKROT_Z_PULPITU = /^Pokaż (wszystkie|na liście zamówień)$/

interface ZamowienieZApi {
  id: number | string
  numer: string
  amount: number
  currency: string
  status: string
}

/**
 * Sprzątanie po teście, odporne na wcześniejszy błąd: każde zamówienie testu (po e-mailu) jest
 * anulowane, a każda jego nierozstrzygnięta sprawa rozstrzygnięta. Krok, który się nie uda, nie
 * zatrzymuje pozostałych; błędy są zbierane i zgłaszane razem na końcu.
 */
async function posprzataj(api: APIRequestContext, email: string): Promise<string[]> {
  const bledy: string[] = []
  const krok = async (opis: string, dzialanie: () => Promise<number>): Promise<void> => {
    try {
      const status = await dzialanie()
      if (status >= 400) bledy.push(`${opis}: HTTP ${status}`)
    } catch (e) {
      bledy.push(`${opis}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  let zamowienia: ZamowienieZApi[] = []
  await krok('odczyt zamówień testu', async () => {
    const odp = await api.get(
      `/api/orders?where[customerEmail][equals]=${encodeURIComponent(email)}&depth=0&limit=10`,
    )
    if (odp.ok()) zamowienia = ((await odp.json()) as { docs: ZamowienieZApi[] }).docs
    return odp.status()
  })
  for (const zamowienie of zamowienia) {
    let sprawy: { id: number }[] = []
    await krok(`odczyt spraw zamówienia ${zamowienie.id}`, async () => {
      const odp = await api.get(
        `/api/sprawy-platnosci?where[and][0][zamowienie][equals]=${zamowienie.id}` +
          '&where[and][1][rozstrzygnieta][equals]=false&depth=0&limit=20',
      )
      if (odp.ok()) sprawy = ((await odp.json()) as { docs: { id: number }[] }).docs
      return odp.status()
    })
    for (const sprawa of sprawy) {
      await krok(`rozstrzygnięcie sprawy ${sprawa.id}`, async () =>
        (
          await api.patch(`/api/sprawy-platnosci/${sprawa.id}`, {
            data: { rozstrzygnieta: true, notatka: 'Sprzątanie po teście e2e.' },
          })
        ).status(),
      )
    }
    if (zamowienie.status === 'anulowane') continue
    await krok(`anulowanie zamówienia ${zamowienie.id}`, async () =>
      (
        await api.post(`/api/panel/zamowienia/${zamowienie.id}/przejscie`, {
          data: { na: 'anulowane' },
        })
      ).status(),
    )
  }
  return bledy
}

const unikalnyEmailSklepu = (przedrostek: string): string =>
  `${przedrostek}-${Date.now()}-${randomUUID().slice(0, 8)}@sklep.test`

async function zamowieniePoEmailu(api: APIRequestContext, email: string): Promise<ZamowienieZApi> {
  const odp = await api.get(
    `/api/orders?where[customerEmail][equals]=${encodeURIComponent(email)}&depth=0&limit=1`,
  )
  expect(odp.status(), 'Odczyt zamówienia testu przez API administratora').toBe(200)
  const { docs } = (await odp.json()) as { docs: ZamowienieZApi[] }
  expect(docs.length, `Brak zamówienia klienta ${email}`).toBe(1)
  return docs[0]
}

/** Webhook dostawcy `testowy` z kwotą większą o 1 zł niż w zamówieniu — sklep zakłada sprawę. */
async function zglosNiezgodnaKwote(
  api: APIRequestContext,
  idPlatnosci: string,
  zamowienie: ZamowienieZApi,
): Promise<void> {
  const cialo = JSON.stringify({
    id: `evt_test_${randomUUID()}`,
    typ: 'platnosc.oplacona',
    idPlatnosci,
    kwotaGrosze: zamowienie.amount + 100,
    waluta: zamowienie.currency,
  })
  const odp = await api.post('/api/platnosci/testowy/webhook', {
    headers: {
      'Content-Type': 'application/json',
      'x-testowy-podpis': podpiszHmac(SEKRET_TESTOWY, cialo),
    },
    data: cialo,
  })
  expect(odp.status(), 'Webhook z niezgodną kwotą: sklep odmawia opłacenia (409)').toBe(409)
}

async function idSprawy(api: APIRequestContext, zamowienieId: number | string): Promise<number> {
  const odp = await api.get(
    `/api/sprawy-platnosci?where[zamowienie][equals]=${zamowienieId}&depth=0&limit=5`,
  )
  expect(odp.status(), 'Odczyt spraw zamówienia przez API administratora').toBe(200)
  const { docs } = (await odp.json()) as { docs: { id: number; rozstrzygnieta?: boolean }[] }
  expect(docs.length, 'Zamówienie testu ma dokładnie jedną sprawę').toBe(1)
  expect(docs[0].rozstrzygnieta).not.toBe(true)
  return docs[0].id
}

/** Zbiera wyjątki strony i błędy konsoli; `sprawdz` porównuje je z pustą listą. */
function nasluchBledow(strona: Page): { sprawdz: (gdzie: string) => void } {
  const bledy: string[] = []
  strona.on('pageerror', (e) => bledy.push(`wyjątek: ${e.message}`))
  strona.on('console', (wiadomosc) => {
    if (wiadomosc.type() !== 'error') return
    const zrodlo = wiadomosc.location().url
    bledy.push(`konsola: ${wiadomosc.text()}${zrodlo ? ` (${zrodlo})` : ''}`)
  })
  return { sprawdz: (gdzie) => expect(bledy, `Błędy przeglądarki: ${gdzie}`).toEqual([]) }
}

/** Lista po filtrze spraw: wiersz zamówienia testu, potem „Filtry” i „Kolumny” otwierają się. */
async function sprawdzListeZeSprawami(strona: Page, numer: string): Promise<void> {
  await expect(strona.getByRole('link', { name: numer, exact: true })).toBeVisible({
    timeout: 45_000,
  })
  await expect(strona.getByRole('link', { name: PIGULKA_SPRAW })).toHaveAttribute(
    'aria-current',
    'page',
  )
  for (const nazwa of ['Filtry', 'Kolumny']) {
    const przycisk = strona.getByRole('button', { name: nazwa, exact: true })
    await kliknijPoHydratacji(przycisk)
    await expect(przycisk, `Okno „${nazwa}” listy zamówień`).toHaveAttribute(
      'aria-expanded',
      'true',
    )
  }
  await strona.waitForLoadState('networkidle')
}

test('panel: lista zamówień ze sprawami płatności bez wyjątków w przeglądarce', async ({
  page,
  browser,
}) => {
  expect(
    SEKRET_TESTOWY.length,
    'Brak PLATNOSCI_TESTOWE_SEKRET (ten sam co w serwerze dev z PLATNOSCI_TESTOWE=1)',
  ).toBeGreaterThanOrEqual(16)

  const email = unikalnyEmailSklepu('perun-sprawy')
  const api = await apiAdmina()
  const admin = await kontekstAdmina(browser)
  let przeszedl = false
  try {
    await wazonDoZamowienia(page)
    await wpiszDane(page, { ...daneKlienta(email), imie: 'Perun' })
    await wybierzDostaweIPlatnosc(page, 'kurier', 'testowy')
    await wyslijFormularz(page)
    await page.waitForURL((adres) => WZOR_BRAMKI_TESTOWEJ.test(adres.pathname), {
      timeout: 45_000,
    })
    const idPlatnosci = new URL(page.url()).searchParams.get('platnosc') ?? ''
    expect(idPlatnosci, 'Bramka testowa bez identyfikatora płatności').not.toBe('')

    const zamowienie = await zamowieniePoEmailu(api, email)
    await zglosNiezgodnaKwote(api, idPlatnosci, zamowienie)
    const sprawa = await idSprawy(api, zamowienie.id)

    const panel = await admin.newPage()
    const bledy = nasluchBledow(panel)

    // Przeglądarka sama pyta o /favicon.ico, gdy ikona z metadanych panelu przychodzi strumieniem.
    const ikona = await panel.request.get('/favicon.ico')
    expect(ikona.status(), '/favicon.ico prowadzi do ikony sklepu').toBe(200)
    expect(ikona.headers()['content-type']).toContain('image/svg+xml')

    // Pigułka nad listą zamówień.
    await wejdz(panel, '/admin/collections/orders')
    await kliknijPoHydratacji(panel.getByRole('link', { name: PIGULKA_SPRAW }))
    await sprawdzListeZeSprawami(panel, zamowienie.numer)
    bledy.sprawdz('lista z pigułki „Płatność do sprawdzenia”')

    // Skrót z pulpitu.
    await wejdz(panel, '/admin')
    const sekcja = panel.getByRole('region', { name: 'Płatności online do sprawdzenia' })
    await expect(sekcja.getByRole('link', { name: zamowienie.numer })).toBeVisible({
      timeout: 45_000,
    })
    await kliknijPoHydratacji(sekcja.getByRole('link', { name: SKROT_Z_PULPITU }))
    await sprawdzListeZeSprawami(panel, zamowienie.numer)
    bledy.sprawdz('lista ze skrótu na pulpicie')

    // Rozstrzygnięta sprawa schodzi z listy po filtrze (stan zamówienia bez zmian).
    const rozstrzygniecie = await api.patch(`/api/sprawy-platnosci/${sprawa}`, {
      data: { rozstrzygnieta: true, notatka: 'Perun: kwota sprawdzona w teście e2e.' },
    })
    expect(rozstrzygniecie.status(), 'Rozstrzygnięcie sprawy przez API').toBe(200)
    await panel.reload()
    await expect(panel.getByRole('link', { name: PIGULKA_SPRAW })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await expect(panel.getByRole('link', { name: zamowienie.numer, exact: true })).toHaveCount(0)
    const poRozstrzygnieciu = await zamowieniePoEmailu(api, email)
    expect(poRozstrzygnieciu.status).toBe('oczekuje-na-platnosc')
    bledy.sprawdz('lista po rozstrzygnięciu sprawy')
    przeszedl = true
  } finally {
    // Sprzątanie także po błędzie: sprawy rozstrzygnięte, zamówienie anulowane.
    const bledySprzatania = await posprzataj(api, email)
    await admin.close()
    await api.dispose()
    // Po udanym teście nieudane sprzątanie jest błędem; po nieudanym nie zasłania pierwotnej przyczyny.
    if (przeszedl) expect(bledySprzatania, 'Sprzątanie po teście').toEqual([])
    else if (bledySprzatania.length) console.error('Sprzątanie po teście:', bledySprzatania)
  }
})
