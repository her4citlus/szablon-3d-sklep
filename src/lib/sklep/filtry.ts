/**
 * Filtry katalogu w parametrach adresu: /sklep?kategoria=na-biurko&material=PLA&sortuj=nazwa&szukaj=wazon.
 * Czyste funkcje — odczyt parametrów (z walidacją) i budowanie adresu dla odnośników filtrów.
 */
import type { FiltryProduktow, Sortowanie } from './typy'

export const SORTOWANIA: { wartosc: Sortowanie; nazwa: string }[] = [
  { wartosc: 'domyslnie', nazwa: 'Domyślnie' },
  { wartosc: 'nowosci', nazwa: 'Od najnowszych' },
  { wartosc: 'cena-rosnaco', nazwa: 'Cena: od najniższej' },
  { wartosc: 'cena-malejaco', nazwa: 'Cena: od najwyższej' },
  { wartosc: 'nazwa', nazwa: 'Nazwa: A–Z' },
]

const MAKS_DLUGOSC_FRAZY = 80

type ParametryAdresu = Record<string, string | string[] | undefined>

const pierwszy = (wartosc: string | string[] | undefined): string =>
  (Array.isArray(wartosc) ? wartosc[0] : wartosc)?.trim() ?? ''

/**
 * Parametry adresu → filtry. Nieznane sortowanie jest pomijane, fraza przycinana do 80 znaków.
 * Kategorię i materiał sprawdza się względem listy z bazy dopiero w stronie (tu tylko kształt).
 */
export function filtryZParametrow(parametry: ParametryAdresu): FiltryProduktow {
  const sortuj = pierwszy(parametry.sortuj)
  const znaneSortowanie = SORTOWANIA.find((s) => s.wartosc === sortuj && s.wartosc !== 'domyslnie')
  const szukaj = pierwszy(parametry.szukaj).slice(0, MAKS_DLUGOSC_FRAZY)
  return {
    kategoria: pierwszy(parametry.kategoria) || undefined,
    material: pierwszy(parametry.material) || undefined,
    sortuj: znaneSortowanie?.wartosc,
    szukaj: szukaj || undefined,
  }
}

/** Adres katalogu dla podanych filtrów; puste wartości nie trafiają do adresu. */
export function adresKatalogu(filtry: FiltryProduktow): string {
  const parametry = new URLSearchParams()
  if (filtry.kategoria) parametry.set('kategoria', filtry.kategoria)
  if (filtry.material) parametry.set('material', filtry.material)
  if (filtry.sortuj && filtry.sortuj !== 'domyslnie') parametry.set('sortuj', filtry.sortuj)
  if (filtry.szukaj) parametry.set('szukaj', filtry.szukaj)
  const zapytanie = parametry.toString()
  return zapytanie ? `/sklep?${zapytanie}` : '/sklep'
}

/** Czy ustawiono jakikolwiek filtr zawężający listę (sortowanie nie zawęża). */
export function saFiltry(filtry: FiltryProduktow): boolean {
  return Boolean(filtry.kategoria || filtry.material || filtry.szukaj)
}
