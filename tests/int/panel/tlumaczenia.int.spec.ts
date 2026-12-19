// @vitest-environment node
/**
 * Nadpisane polskie teksty panelu (`src/panel/tlumaczenia.ts`): każdy klucz istnieje w Payload albo
 * we wtyczce sklepu (literówka w kluczu nic by nie zmieniła), a tekst używa tylko zmiennych
 * z oryginału — `{{label}}` spoza oryginału zostałby w panelu dosłownie.
 */
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { en as payloadEn } from '@payloadcms/translations/languages/en'
import { pl as payloadPl } from '@payloadcms/translations/languages/pl'
import { describe, expect, it } from 'vitest'

import { TLUMACZENIA_PANELU } from '@/panel/tlumaczenia'

type Slownik = Record<string, Record<string, string>>

const zmienne = (tekst: string): string[] =>
  [...tekst.matchAll(/{{\s*(\w+)\s*}}/g)].map((m) => m[1]!)

async function oryginal(przestrzen: string): Promise<{ en: Slownik; pl: Slownik }> {
  if (przestrzen === 'plugin-ecommerce') {
    // Wtyczka nie eksportuje plików tłumaczeń (pole `exports`), więc import po ścieżce pliku.
    const plik = (jezyk: string) =>
      pathToFileURL(
        path.resolve(
          'node_modules/@payloadcms/plugin-ecommerce/dist/translations/languages',
          `${jezyk}.js`,
        ),
      ).href
    const { enTranslations } = (await import(plik('en'))) as { enTranslations: Slownik }
    const { plTranslations } = (await import(plik('pl'))) as { plTranslations: Slownik }
    return { en: enTranslations, pl: plTranslations }
  }
  if (przestrzen === 'plugin-seo') {
    // Jak wyżej: pliki tłumaczeń wtyczki SEO tylko po ścieżce.
    const plik = (jezyk: string) =>
      pathToFileURL(
        path.resolve('node_modules/@payloadcms/plugin-seo/dist/translations', `${jezyk}.js`),
      ).href
    const { en } = (await import(plik('en'))) as { en: Slownik }
    const { pl } = (await import(plik('pl'))) as { pl: Slownik }
    return { en, pl }
  }
  return {
    en: payloadEn.translations as unknown as Slownik,
    pl: payloadPl.translations as unknown as Slownik,
  }
}

const wpisy = Object.entries(TLUMACZENIA_PANELU.pl as unknown as Slownik).flatMap(
  ([przestrzen, klucze]) =>
    Object.entries(klucze).map(([klucz, tekst]) => [przestrzen, klucz, tekst] as const),
)

describe('TLUMACZENIA_PANELU', () => {
  it.each(wpisy)('%s:%s istnieje i nie dodaje zmiennych', async (przestrzen, klucz, tekst) => {
    const { en, pl } = await oryginal(przestrzen)
    expect(pl[przestrzen]?.[klucz], 'klucz w polskim tłumaczeniu').toEqual(expect.any(String))
    const dozwolone = zmienne(en[przestrzen]?.[klucz] ?? pl[przestrzen]![klucz]!)
    for (const nazwa of zmienne(tekst)) expect(dozwolone).toContain(nazwa)
  })

  it('poprawia teksty, które sprzedawca widzi najczęściej', () => {
    const { general, version } = TLUMACZENIA_PANELU.pl
    expect(general.trash).toBe('Kosz')
    expect(general.all).toBe('Wszystkie')
    expect(general.searchBy).toContain('{{label}}')
    expect(`${general.true}/${general.false}`.toLowerCase()).toBe('tak/nie')
    expect(version.unpublish).toBe('Ukryj w sklepie')
    expect(version.aboutToUnpublish).not.toMatch(/dokument|Jesteś pewien/)
  })

  it('pisze „e-mail” z łącznikiem i mówi o SEO po ludzku', () => {
    const { general, 'plugin-seo': seo } = TLUMACZENIA_PANELU.pl
    expect(general.email).toBe('E-mail')
    const wszystkie = wpisy.map(([, , tekst]) => tekst).join('\n')
    expect(wszystkie).not.toMatch(/\bEmail\b|\bemail\b/)
    expect(seo.checksPassing).toBe('Spełnione {{current}} z {{max}} zaleceń')
    expect(seo.tooShort).toBe('Za krótki')
  })
})

describe('tłumaczenia w zbudowanym configu', () => {
  // Wtyczka sklepu zastępuje gałąź `plugin-ecommerce` własną; bez `tlumaczeniaPoWtyczkach`
  // panel pokazywał „Email klienta”, „Włącz warianty”, „Magazyn”.
  it('poprawki wtyczki sklepu i „Stan” przetrwały budowanie configu', async () => {
    const { default: config } = await import('@/payload.config')
    const pl = (await config).i18n.translations?.pl as unknown as Slownik
    const { 'plugin-ecommerce': sklep } = TLUMACZENIA_PANELU.pl as unknown as Slownik
    for (const [klucz, tekst] of Object.entries(sklep!)) {
      expect(pl['plugin-ecommerce']?.[klucz], klucz).toBe(tekst)
    }
    expect(pl['plugin-ecommerce']?.customerEmail).toBe('E-mail klienta')
    expect(pl.version?.status).toBe('Stan')
    expect(pl.general?.email).toBe('E-mail')
  })
})
