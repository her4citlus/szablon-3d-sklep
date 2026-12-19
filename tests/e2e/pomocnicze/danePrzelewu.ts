import { expect, request, type APIRequestContext } from '@playwright/test'

/**
 * Sklep oferuje przelew tylko z danymi do wpłaty w ustawieniach, a zasiew celowo ich nie wpisuje
 * (nikt nie powinien zostawić w sklepie cudzego numeru konta). Testy, które potrzebują przelewu albo
 * formularza zamówienia bez innych płatności (build produkcyjny nie ma dostawcy `testowy`), wpisują
 * na czas testu wyraźnie fikcyjne dane i potem przywracają poprzednie.
 */
const DANE_FIKCYJNE = {
  odbiorca: 'Sklep testowy (dane fikcyjne)',
  // 26 zer z poprawną sumą kontrolną: przechodzi walidację, nie jest niczyim rachunkiem.
  numerRachunku: 'PL04000000000000000000000000',
  telefonBlik: '',
  dopisek: '',
}

interface Platnosci {
  odbiorca?: string | null
  numerRachunku?: string | null
  telefonBlik?: string | null
  dopisek?: string | null
}

const kompletne = (p: Platnosci | undefined): boolean =>
  Boolean(p?.telefonBlik?.trim() || (p?.odbiorca?.trim() && p?.numerRachunku?.trim()))

async function zalogujApi(): Promise<{ api: APIRequestContext; token: string }> {
  const email = process.env.SEED_ADMIN_EMAIL
  const haslo = process.env.SEED_ADMIN_PASSWORD
  expect(email && haslo, 'Brak SEED_ADMIN_EMAIL lub SEED_ADMIN_PASSWORD w .env').toBeTruthy()
  const api = await request.newContext({
    baseURL: process.env.E2E_BAZA_URL ?? 'http://localhost:3210',
  })
  const odp = await api.post('/api/users/login', { data: { email, password: haslo } })
  expect(odp.status(), 'Logowanie administratora przez API (dane do przelewu w teście)').toBe(200)
  const { token } = (await odp.json()) as { token?: string }
  expect(token, 'Logowanie przez API nie zwróciło tokenu').toBeTruthy()
  return { api, token: token! }
}

async function zapiszPlatnosci(api: APIRequestContext, token: string, platnosci: Platnosci) {
  const odp = await api.post('/api/globals/ustawienia-sklepu', {
    headers: { Authorization: `JWT ${token}` },
    data: { platnosci },
  })
  expect(odp.status(), 'Zapis danych do przelewu w ustawieniach sklepu').toBe(200)
}

/**
 * Wpisuje fikcyjne dane do przelewu, jeśli sklep ich nie ma. Zwraca funkcję, która przywraca stan
 * sprzed testu (nic nie robi, gdy dane już były).
 */
export async function zapewnijDanePrzelewu(): Promise<() => Promise<void>> {
  const { api, token } = await zalogujApi()
  const odczyt = await api.get('/api/globals/ustawienia-sklepu?depth=0', {
    headers: { Authorization: `JWT ${token}` },
  })
  expect(odczyt.status(), 'Odczyt ustawień sklepu jako administrator').toBe(200)
  const poprzednie = ((await odczyt.json()) as { platnosci?: Platnosci }).platnosci
  if (kompletne(poprzednie)) {
    await api.dispose()
    return async () => {}
  }
  await zapiszPlatnosci(api, token, DANE_FIKCYJNE)
  return async () => {
    await zapiszPlatnosci(api, token, {
      odbiorca: poprzednie?.odbiorca ?? '',
      numerRachunku: poprzednie?.numerRachunku ?? '',
      telefonBlik: poprzednie?.telefonBlik ?? '',
      dopisek: poprzednie?.dopisek ?? '',
    })
    await api.dispose()
  }
}
