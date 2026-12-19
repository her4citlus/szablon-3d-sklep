import Image from 'next/image'
import Link from 'next/link'

import { sciezkaPliku } from '@/lib/sklep/adres'
import type { Logo as LogoSklepu } from '@/lib/sklep/typy'

interface LogoProps {
  nazwa: string
  /** Obraz z ustawień sklepu; bez niego logo to nazwa sklepu złożona krojem nagłówków. */
  logo: LogoSklepu | null
  /** Pełna etykieta odnośnika dla czytników, np. „Warstwa, strona główna”. */
  etykieta?: string
}

/** Wymiary zastępcze, gdy panel nie zna wymiarów pliku (np. SVG); wysokość ustala CSS. */
const SZEROKOSC_ZASTEPCZA = 160
const WYSOKOSC_ZASTEPCZA = 40

/** Logo sklepu w nagłówku i stopce: odnośnik do strony głównej z obrazem albo samą nazwą. */
export function Logo({ nazwa, logo, etykieta }: LogoProps) {
  const sciezka = logo ? sciezkaPliku(logo.url) : null
  return (
    <Link className="logo" href="/" aria-label={etykieta}>
      {logo && sciezka ? (
        <Image
          className="logo__obraz"
          src={sciezka}
          // Odnośnik z etykietą ma już nazwę; bez etykiety nazwą odnośnika jest opis obrazu.
          alt={etykieta ? '' : logo.alt || nazwa}
          width={logo.szerokosc ?? SZEROKOSC_ZASTEPCZA}
          height={logo.wysokosc ?? WYSOKOSC_ZASTEPCZA}
          // Optymalizator obrazów Next nie przyjmuje SVG; plik wektorowy idzie bez przeróbki.
          unoptimized={/\.svg(\?|$)/i.test(sciezka)}
        />
      ) : (
        nazwa
      )}
    </Link>
  )
}
