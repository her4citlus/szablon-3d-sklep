import { mkdir, writeFile } from 'node:fs/promises'

import { request, type FullConfig } from '@playwright/test'

import { BAZA_URL, KATALOG_SESJI, PLIK_PLATNOSCI_PRZED, PLIK_SESJI_ADMINA } from './administrator'
import sprawdzSerwer from './sprawdz-serwer'

/**
 * Przygotowanie przebiegu testów dodatkowych:
 * 1. sklep odpowiada (ten sam warunek co w bramkach);
 * 2. administrator z `corepack pnpm seed` loguje się JEDEN raz (limit logowań z jednego IP),
 *    a ciasteczko sesji trafia do pliku dla testów panelu;
 * 3. sklep dostaje wyraźnie fikcyjne dane do przelewu, jeśli ich nie ma (zasiew ich nie wpisuje,
 *    a bez nich nie ma płatności `przelew`). Poprzednie dane trafiają do pliku i przywraca je
 *    `sprzatanie-dodatkowe.ts`.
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

function wymagaj(warunek: unknown, komunikat: string): void {
  if (!warunek) throw new Error(komunikat)
}

export default async function przygotowanie(config: FullConfig): Promise<void> {
  await sprawdzSerwer(config)

  const email = process.env.SEED_ADMIN_EMAIL
  const haslo = process.env.SEED_ADMIN_PASSWORD
  wymagaj(
    email && haslo,
    'Brak SEED_ADMIN_EMAIL lub SEED_ADMIN_PASSWORD w .env (konto z `corepack pnpm seed`)',
  )

  const api = await request.newContext({ baseURL: BAZA_URL })
  try {
    const logowanie = await api.post('/api/users/login', { data: { email, password: haslo } })
    wymagaj(
      logowanie.status() === 200,
      `Logowanie administratora przez API zwróciło HTTP ${logowanie.status()} ` +
        '(429 = limit prób logowania z tego IP; uruchom serwer od nowa albo odczekaj 15 minut)',
    )
    const { token } = (await logowanie.json()) as { token?: string }
    wymagaj(token, 'Logowanie administratora nie zwróciło tokenu')

    await mkdir(KATALOG_SESJI, { recursive: true })
    // Ciasteczko `payload-token` z odpowiedzi logowania — to samo, które dostaje przeglądarka.
    await api.storageState({ path: PLIK_SESJI_ADMINA })

    const naglowki = { Authorization: `JWT ${token}` }
    const odczyt = await api.get('/api/globals/ustawienia-sklepu?depth=0', { headers: naglowki })
    wymagaj(odczyt.status() === 200, `Odczyt ustawień sklepu zwrócił HTTP ${odczyt.status()}`)
    const poprzednie = ((await odczyt.json()) as { platnosci?: Platnosci }).platnosci
    if (kompletne(poprzednie)) {
      await writeFile(PLIK_PLATNOSCI_PRZED, JSON.stringify({ zmieniono: false }))
      return
    }
    const zapis = await api.post('/api/globals/ustawienia-sklepu', {
      headers: naglowki,
      data: { platnosci: DANE_FIKCYJNE },
    })
    wymagaj(zapis.status() === 200, `Zapis danych do przelewu zwrócił HTTP ${zapis.status()}`)
    await writeFile(
      PLIK_PLATNOSCI_PRZED,
      JSON.stringify({
        zmieniono: true,
        platnosci: {
          odbiorca: poprzednie?.odbiorca ?? '',
          numerRachunku: poprzednie?.numerRachunku ?? '',
          telefonBlik: poprzednie?.telefonBlik ?? '',
          dopisek: poprzednie?.dopisek ?? '',
        },
      }),
    )
  } finally {
    await api.dispose()
  }
}
