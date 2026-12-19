/**
 * Adres powrotu po zalogowaniu lub rejestracji (`?powrot=` albo stary `?redirect=` z szablonu).
 *
 * Przyjmujemy wyłącznie ścieżkę w obrębie sklepu: zaczyna się od jednego `/`, nie od `//` ani `/\`,
 * bez znaków sterujących i ukośników wstecznych. Wszystko inne prowadzi na `/konto`,
 * żeby odnośnik z cudzej strony nie mógł po zalogowaniu wyprowadzić klienta poza sklep.
 * Czysta funkcja bez importów serwerowych.
 */

export const DOMYSLNY_POWROT = '/konto'

const MAKS_DLUGOSC = 512

/** Adresy, na które nie ma sensu wracać po zalogowaniu (wylogowałyby klienta od razu). */
const BEZ_POWROTU = ['/wyloguj', '/logout']

type Parametr = string | string[] | null | undefined

function pierwszy(wartosc: Parametr): string | undefined {
  if (Array.isArray(wartosc)) return wartosc[0]
  return wartosc ?? undefined
}

function zawieraZnakSterujacy(tekst: string): boolean {
  for (const znak of tekst) {
    const kod = znak.charCodeAt(0)
    if (kod < 0x20 || kod === 0x7f) return true
  }
  return false
}

/** Zwraca `adres`, jeśli to bezpieczna ścieżka w sklepie, a w przeciwnym razie `zapasowy`. */
export function bezpiecznyPowrot(adres: Parametr, zapasowy: string = DOMYSLNY_POWROT): string {
  const sciezka = pierwszy(adres)?.trim()
  if (!sciezka || sciezka.length > MAKS_DLUGOSC) return zapasowy
  if (!sciezka.startsWith('/') || sciezka.startsWith('//')) return zapasowy
  if (sciezka.includes('\\') || zawieraZnakSterujacy(sciezka)) return zapasowy

  // Druga linia obrony: po rozwinięciu względem dowolnej domeny adres musi na niej zostać.
  const baza = 'http://sklep.invalid'
  let url: URL
  try {
    url = new URL(sciezka, baza)
  } catch {
    return zapasowy
  }
  if (url.origin !== baza) return zapasowy
  if (BEZ_POWROTU.some((zly) => url.pathname === zly || url.pathname.startsWith(`${zly}/`))) {
    return zapasowy
  }
  return sciezka
}

/** Adres powrotu z parametrów strony: najpierw `powrot`, potem `redirect` ze starych odnośników. */
export function powrotZParametrow(
  parametry: Record<string, Parametr>,
  zapasowy: string = DOMYSLNY_POWROT,
): string {
  const powrot = pierwszy(parametry.powrot)
  return bezpiecznyPowrot(powrot ? powrot : parametry.redirect, zapasowy)
}

/** Parametr `?powrot=` do doklejenia do odnośnika (pusty, gdy powrót to i tak `/konto`). */
export function parametrPowrotu(powrot: string): string {
  return powrot === DOMYSLNY_POWROT ? '' : `?powrot=${encodeURIComponent(powrot)}`
}
