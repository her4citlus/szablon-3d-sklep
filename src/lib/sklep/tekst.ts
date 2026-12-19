/**
 * Drobne funkcje tekstowe witryny (polska typografia i odmiana). Bez importów serwerowych.
 */
import type { ProduktSkrot, WymiaryMm } from './typy'

/** Spacja niełamiąca U+00A0 (z kodu znaku, żeby była widoczna w źródle). */
const TWARDA_SPACJA = String.fromCharCode(160)

/** Krótkie spójniki i przyimki nie zostają na końcu wiersza (twarda spacja po nich). */
export function bezSierotek(tekst: string): string {
  // Lookbehind zamiast grupy, żeby złapać też dwa krótkie słowa pod rząd („i do domu”).
  return tekst.replace(/(?<![^\s])([aiouwz]|do|na|po|od|za|we|ze|ku)\s+/gi, `$1${TWARDA_SPACJA}`)
}

/** Odmiana rzeczownika po liczbie: odmiana(2, 'rzecz', 'rzeczy', 'rzeczy') → „rzeczy”. */
export function odmiana(n: number, jedna: string, kilka: string, wiele: string): string {
  if (n === 1) return jedna
  const reszta10 = n % 10
  const reszta100 = n % 100
  return reszta10 >= 2 && reszta10 <= 4 && (reszta100 < 12 || reszta100 > 14) ? kilka : wiele
}

/** Liczba po polsku (przecinek dziesiętny), np. 0.2 → „0,2”. */
export function formatujLiczbe(wartosc: number): string {
  return wartosc.toLocaleString('pl-PL')
}

/** Największy wymiar w milimetrach albo null, gdy nie podano żadnego. */
export function najwiekszyWymiar(wymiary: WymiaryMm): number | null {
  const liczby = [wymiary.szerokosc, wymiary.glebokosc, wymiary.wysokosc].filter(
    (w): w is number => typeof w === 'number',
  )
  return liczby.length > 0 ? Math.max(...liczby) : null
}

/** Liczba z jednostką po twardej spacji, np. 44.7 i „mm” → „44,7 mm”. Jedno miejsce dla wymiarów i wag. */
function zJednostka(wartosc: number, jednostka: string): string {
  return `${formatujLiczbe(wartosc)}${TWARDA_SPACJA}${jednostka}`
}

/** Wymiary w kolejności szerokość × głębokość × wysokość, np. „39 × 44,7 × 4,8 mm”; null bez wymiarów. */
export function formatujWymiary(wymiary: WymiaryMm): string | null {
  const liczby = [wymiary.szerokosc, wymiary.glebokosc, wymiary.wysokosc].filter(
    (w): w is number => typeof w === 'number',
  )
  if (liczby.length === 0) return null
  return `${liczby.map(formatujLiczbe).join(' × ')}${TWARDA_SPACJA}mm`
}

/** Waga produktu, np. 12.5 → „12,5 g”. */
export function formatujWage(gramy: number): string {
  return zJednostka(gramy, 'g')
}

/** Wysokość warstwy druku, np. 0.16 → „0,16 mm”. */
export function formatujWarstwe(milimetry: number): string {
  return zJednostka(milimetry, 'mm')
}

/** Linia danych pod nazwą na kaflu, np. „PLA mat · 180 mm”. */
export function liniaDanych(produkt: Pick<ProduktSkrot, 'material' | 'wymiaryMm'>): string {
  const wymiar = najwiekszyWymiar(produkt.wymiaryMm)
  return [produkt.material, wymiar === null ? null : zJednostka(wymiar, 'mm')]
    .filter(Boolean)
    .join(' · ')
}

/** Czas druku: poniżej godziny w minutach, np. 0.75 → „45 min”, 6 → „6 godz.”. */
export function formatujCzasDruku(godziny: number): string {
  return godziny < 1 ? `${Math.round(godziny * 60)} min` : `${formatujLiczbe(godziny)} godz.`
}
