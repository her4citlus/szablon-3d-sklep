/**
 * Waluta sklepu: tylko złoty, ceny brutto w groszach (liczba całkowita).
 *
 * Plik nie importuje niczego z serwera, więc można go używać zarówno w konfiguracji
 * Payload, jak i w komponentach klienckich.
 */

/** Konfiguracja waluty w formacie wtyczki `@payloadcms/plugin-ecommerce` (typ `Currency`). */
export const PLN = {
  code: 'PLN',
  decimals: 2,
  label: 'Złoty',
  symbol: 'zł',
}

/** Konfiguracja walut przekazywana do wtyczki i do `EcommerceProvider`. */
export const konfiguracjaWalut = {
  defaultCurrency: 'PLN',
  supportedCurrencies: [PLN],
}

const formatLiczby = new Intl.NumberFormat('pl-PL', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  // 'always' grupuje także liczby czterocyfrowe (1 250,00); domyślnie pl-PL tego nie robi.
  useGrouping: 'always',
})

/**
 * Zamienia grosze na tekst ceny po polsku.
 *
 * `formatujCene(3900)` → `"39,00 zł"`, `formatujCene(125000)` → `"1 250,00 zł"`.
 * Wszystkie spacje w wyniku są niełamiące (U+00A0), żeby cena nie rozpadała się na dwa wiersze.
 */
export function formatujCene(grosze: number): string {
  if (!Number.isFinite(grosze)) {
    throw new TypeError(`formatujCene: oczekiwano liczby groszy, otrzymano ${String(grosze)}`)
  }
  const tekst = formatLiczby.format(Math.round(grosze) / 100)
  return `${tekst.replace(/\s/g, ' ')} zł`
}
