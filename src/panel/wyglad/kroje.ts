import { Bricolage_Grotesque, Onest } from 'next/font/google'

/**
 * Te same dwie rodziny co w witrynie (`src/app/(app)/layout.tsx`, docs/KIERUNEK.md): nagłówki
 * Bricolage Grotesque, reszta Onest. Pliki serwuje sam sklep (next/font), nie CDN.
 * Układ panelu generuje Payload i nie wolno go zmieniać, więc kroje trafiają do panelu przez
 * `BarwySklepu` jako zmienne CSS (`--font-body` Payloadu i `--sklep-kroj-naglowki`).
 */
const krojNaglowkow = Bricolage_Grotesque({
  subsets: ['latin', 'latin-ext'],
  axes: ['opsz'],
  display: 'swap',
})

const krojTekstu = Onest({
  subsets: ['latin', 'latin-ext'],
  display: 'swap',
})

const ZAPAS = 'system-ui, sans-serif'

/**
 * Arkusz ze zmiennymi krojów. Treść pochodzi wyłącznie z `next/font` (stałe nazwy rodzin z
 * cudzysłowami), nie z bazy ani od użytkownika — dlatego wolno ją wstawić bez kodowania.
 */
export const ZMIENNE_KROJOW = `:root{--font-body:${krojTekstu.style.fontFamily}, ${ZAPAS};--sklep-kroj-naglowki:${krojNaglowkow.style.fontFamily}, ${ZAPAS}}`
