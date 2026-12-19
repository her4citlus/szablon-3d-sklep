/**
 * Adres webhooka Discord z Ustawień sklepu (zakładka Powiadomienia). Jedna reguła dla pola w panelu
 * (`validate`) i dla wysyłki (`./discord.ts` sprawdza adres jeszcze raz przed każdym `fetch`).
 *
 * Sklep wysyła żądanie pod adres wpisany w panelu, więc dopuszczamy wyłącznie webhooki Discorda:
 * `https://discord.com/api/webhooks/<id>/<token>` albo ta sama ścieżka na `discordapp.com`.
 * Bez innych hostów, portów, loginu w adresie, parametrów i fragmentów (ochrona przed SSRF).
 * Plik bez importów serwerowych — konfiguracja globalu ładuje go także w przeglądarce panelu.
 */
const HOSTY_DISCORD = new Set(['discord.com', 'discordapp.com'])
const SCIEZKA_WEBHOOKA = /^\/api\/webhooks\/\d{5,30}\/[A-Za-z0-9_-]{20,200}$/
export const MAKS_DLUGOSC_ADRESU_DISCORD = 300

export const KOMUNIKAT_ZLEGO_ADRESU_DISCORD =
  'Wklej adres webhooka skopiowany z Discorda: zaczyna się od https://discord.com/api/webhooks/ (albo https://discordapp.com/api/webhooks/).'

/** Oczyszczony adres webhooka Discord albo `null`, gdy wartość nim nie jest. */
export function adresWebhookaDiscord(wartosc: unknown): string | null {
  if (typeof wartosc !== 'string') return null
  const tekst = wartosc.trim()
  if (!tekst || tekst.length > MAKS_DLUGOSC_ADRESU_DISCORD) return null
  let adres: URL
  try {
    adres = new URL(tekst)
  } catch {
    return null
  }
  if (adres.protocol !== 'https:') return null
  if (!HOSTY_DISCORD.has(adres.hostname)) return null
  if (adres.port || adres.username || adres.password || adres.search || adres.hash) return null
  // `new URL` skleja „..” i koduje znaki — porównujemy ze ścieżką po normalizacji i z oryginałem.
  if (!SCIEZKA_WEBHOOKA.test(adres.pathname) || !tekst.endsWith(adres.pathname)) return null
  return `https://${adres.hostname}${adres.pathname}`
}

/** `validate` pola „Adres webhooka Discord”: puste pole jest dozwolone (powiadomienia wyłączone). */
export function walidujWebhookDiscord(wartosc: unknown): true | string {
  if (wartosc == null || (typeof wartosc === 'string' && wartosc.trim() === '')) return true
  return adresWebhookaDiscord(wartosc) ? true : KOMUNIKAT_ZLEGO_ADRESU_DISCORD
}
