import type { Config, Plugin } from 'payload'

import { TLUMACZENIA_PANELU } from './tlumaczenia'

type Tlumaczenia = NonNullable<NonNullable<Config['i18n']>['translations']>
type Galaz = Record<string, unknown>

/** Scala tłumaczenia dwa poziomy w głąb (język → przestrzeń nazw → klucz); `nad` wygrywa. */
function scal(pod: Tlumaczenia | undefined, nad: Tlumaczenia): Tlumaczenia {
  const wynik: Record<string, Galaz> = { ...(pod as Record<string, Galaz> | undefined) }
  for (const [jezyk, przestrzenie] of Object.entries(nad as Record<string, Galaz>)) {
    const dotad = wynik[jezyk] ?? {}
    const jezykWynik: Galaz = { ...dotad }
    for (const [przestrzen, klucze] of Object.entries(przestrzenie)) {
      jezykWynik[przestrzen] = { ...(dotad[przestrzen] as Galaz | undefined), ...(klucze as Galaz) }
    }
    wynik[jezyk] = jezykWynik
  }
  return wynik as Tlumaczenia
}

/**
 * Wtyczka sklepu (`@payloadcms/plugin-ecommerce`) zastępuje całą swoją gałąź tłumaczeń
 * (`plugin-ecommerce`) własną, więc poprawki z `tlumaczenia.ts` — np. „E-mail klienta” zamiast
 * „Email klienta” — znikały. Ta wtyczka stoi na końcu listy i kładzie poprawki ponownie.
 */
export const tlumaczeniaPoWtyczkach: Plugin = (config) => ({
  ...config,
  i18n: {
    ...config.i18n,
    translations: scal(config.i18n?.translations, TLUMACZENIA_PANELU as Tlumaczenia),
  },
})
