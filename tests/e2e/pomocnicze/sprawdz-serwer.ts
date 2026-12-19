import type { FullConfig } from '@playwright/test'

/**
 * Przed testami sprawdza, czy sklep odpowiada. Bez tego każdy test padałby po 45 s
 * na `page.goto` z niejasnym komunikatem.
 */
export default async function sprawdzSerwer(config: FullConfig): Promise<void> {
  const baza = config.projects[0]?.use.baseURL ?? 'http://localhost:3210'
  try {
    const odpowiedz = await fetch(baza, { redirect: 'manual', signal: AbortSignal.timeout(15_000) })
    if (odpowiedz.status >= 500) {
      throw new Error(`strona główna zwraca HTTP ${odpowiedz.status}`)
    }
  } catch (blad) {
    const powod = blad instanceof Error ? blad.message : String(blad)
    throw new Error(
      `Sklep nie odpowiada pod ${baza} (${powod}). Uruchom serwer: \`corepack pnpm build && corepack pnpm start\` ` +
        '(albo `corepack pnpm dev`) i ustaw E2E_BAZA_URL, jeśli port jest inny niż 3210. ' +
        'Bramki uruchamiane przez `corepack pnpm bramki` startują serwer same.',
    )
  }
}
