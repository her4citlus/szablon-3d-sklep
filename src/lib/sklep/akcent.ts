/**
 * Akcent sklepu jako klucz dla CSS. Witryna ustawia `data-akcent="<klucz>"` na `<html>`,
 * a kolory dla każdego klucza są w pliku tokenów (`src/app/(app)/tokeny.css`).
 * Dzięki temu komponenty nie znają wartości koloru akcentu.
 */
import { BIEL, kontrast, MIN_KONTRAST, ocenAkcent, TUSZ } from './kontrast'
import { AKCENTY, WZOR_HEX } from './stale'

export type KluczAkcentu = 'pomarancz' | 'zolty' | 'kobalt' | 'zielen' | 'roz'

const KLUCZE: Record<(typeof AKCENTY)[number]['hex'], KluczAkcentu> = {
  '#FF5B24': 'pomarancz',
  '#FFC421': 'zolty',
  '#2F5BFF': 'kobalt',
  '#1FA971': 'zielen',
  '#FF6FAE': 'roz',
}

export const AKCENT_DOMYSLNY: KluczAkcentu = 'pomarancz'

/** Zamienia kolor akcentu z ustawień sklepu na klucz CSS; nieznana wartość daje akcent domyślny. */
export function kluczAkcentu(hex: string | null | undefined): KluczAkcentu {
  const znormalizowany = (hex ?? '').trim().toUpperCase()
  return (KLUCZE as Record<string, KluczAkcentu>)[znormalizowany] ?? AKCENT_DOMYSLNY
}

/** Akcent, który zastępuje domyślny pomarańcz w motywie nocnym (`[data-motyw="nocny"]` w tokenach). */
const AKCENT_NOCNY_ZAMIAST_DOMYSLNEGO = '#FFC421'

/**
 * Kolor akcentu, który klient naprawdę zobaczy w danym motywie: w nocnym domyślny pomarańcz
 * zmienia się w żółty (tak jak w `src/app/(app)/tokeny.css`), pozostałe kolory zostają bez zmian.
 * Dla podglądu w panelu, który nie korzysta z tokenów witryny.
 */
export function akcentWMotywie(hex: string, motyw: 'jasny' | 'nocny'): string {
  const znormalizowany = hex.trim().toUpperCase()
  const czyDomyslny = (KLUCZE as Record<string, KluczAkcentu>)[znormalizowany] === 'pomarancz'
  return motyw === 'nocny' && czyDomyslny ? AKCENT_NOCNY_ZAMIAST_DOMYSLNEGO : znormalizowany
}

/** Akcent spoza gotowej piątki (sprzedawca wpisał własny kolor w panelu). */
export const AKCENT_WLASNY = 'wlasny'

export interface AkcentStrony {
  /** Wartość atrybutu `data-akcent` na `<html>`. */
  klucz: KluczAkcentu | typeof AKCENT_WLASNY
  /** Zmienne CSS dla akcentu własnego; gotowe akcenty mają kolory w pliku tokenów. */
  zmienne?: Record<'--akcent-wlasny' | '--na-akcencie-wlasny', string>
}

/**
 * Akcent z ustawień sklepu dla układu strony. Kolor z gotowej piątki daje klucz z pliku tokenów,
 * dowolny inny `#RRGGBB` — klucz „wlasny” i dwie zmienne: akcent oraz kolor tekstu na akcencie
 * (`Ustawienia.naAkcencie`, policzony z kontrastu). Zła wartość, kolor, na którym żaden tekst
 * nie ma kontrastu 4,5:1, i kolor o kontraście z tłem strony poniżej 3:1 (`ocenAkcent`) dają
 * akcent domyślny.
 */
export function akcentStrony(
  akcent: string | null | undefined,
  naAkcencie: string | null | undefined,
): AkcentStrony {
  const hex = (akcent ?? '').trim().toUpperCase()
  if (Object.hasOwn(KLUCZE, hex) || !WZOR_HEX.test(hex)) return { klucz: kluczAkcentu(hex) }
  const ocena = ocenAkcent(hex)
  const najlepszy = ocena.tekst
  // Ani tusz, ani biel nie dają czytelnego tekstu na tym kolorze (przyciski byłyby nieczytelne)
  // albo kolor zlewa się z tłem jasnym lub nocnym (np. zapisany przed wprowadzeniem tej reguły).
  if (!ocena.dopuszczalny) return { klucz: AKCENT_DOMYSLNY }
  const podany = (naAkcencie ?? '').trim().toUpperCase()
  // Kolor tekstu z ustawień, jeśli to tusz albo biel o wystarczającym kontraście; inaczej z kontrastu.
  const czytelnyPodany =
    (podany === BIEL || podany === TUSZ) && kontrast(hex, podany) >= MIN_KONTRAST
  const tekst = czytelnyPodany ? podany : najlepszy.kolor
  return {
    klucz: AKCENT_WLASNY,
    zmienne: { '--akcent-wlasny': hex, '--na-akcencie-wlasny': tekst },
  }
}
