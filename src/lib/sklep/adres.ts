/**
 * Adresy plików z Payload. Czysta funkcja bez importów serwerowych — działa także w przeglądarce.
 */

const PRZEDROSTEK_API = '/api/'

/**
 * Adres pliku jako ścieżka względna witryny. Payload z ustawionym `serverURL` zwraca adresy
 * bezwzględne (np. `http://localhost:3210/api/media/file/x.webp`), a optymalizator obrazów Next
 * odrzuca adresy bezwzględne wskazujące na sieć prywatną. Pliki własnego API (`/api/...`)
 * zamieniamy więc na ścieżkę; adresy zewnętrznych magazynów plików zostają bez zmian.
 */
export function sciezkaPliku(url: string): string {
  if (url.startsWith('/')) return url
  try {
    const adres = new URL(url)
    return adres.pathname.startsWith(PRZEDROSTEK_API) ? `${adres.pathname}${adres.search}` : url
  } catch {
    return url
  }
}
