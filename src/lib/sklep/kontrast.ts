/**
 * Kontrast tekstu na akcencie i akcentu z tłem strony (WCAG 2). Czyste funkcje bez importów serwerowych — używa ich
 * warstwa danych witryny (`pobierzUstawienia().naAkcencie`) i pole akcentu w panelu.
 */
import { AKCENTY, WZOR_HEX } from './stale'

/** Kolory tekstu z docs/KIERUNEK.md: tusz i biel. Z nich wybierany jest tekst na akcencie. */
export const TUSZ = '#17181C'
export const BIEL = '#FFFFFF'
/** Najmniejszy kontrast tekstu na akcencie (WCAG AA dla zwykłego tekstu). */
export const MIN_KONTRAST = 4.5

function kanal(wartosc: number): number {
  const c = wartosc / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

function luminancja(hex: string): number {
  const liczba = Number.parseInt(hex.slice(1), 16)
  const r = (liczba >> 16) & 0xff
  const g = (liczba >> 8) & 0xff
  const b = liczba & 0xff
  return 0.2126 * kanal(r) + 0.7152 * kanal(g) + 0.0722 * kanal(b)
}

/** Kontrast dwóch kolorów #RRGGBB według WCAG 2 (od 1 do 21). Dla złego formatu zwraca 1. */
export function kontrast(hexA: string, hexB: string): number {
  if (!WZOR_HEX.test(hexA) || !WZOR_HEX.test(hexB)) return 1
  const a = luminancja(hexA)
  const b = luminancja(hexB)
  const [jasny, ciemny] = a >= b ? [a, b] : [b, a]
  return (jasny + 0.05) / (ciemny + 0.05)
}

export interface TekstNaAkcencie {
  /** Kolor tekstu (#17181C albo #FFFFFF) o lepszym kontraście z akcentem. */
  kolor: string
  /** Kontrast tego tekstu z akcentem, zaokrąglony do dwóch miejsc. */
  kontrast: number
  /** Czy kontrast spełnia minimum 4,5:1. */
  wystarczajacy: boolean
}

/** Tło strony (`--tlo`) w motywie jasnym i nocnym — `src/app/(app)/tokeny.css`, docs/KIERUNEK.md. */
export const TLO_JASNE = '#F3F1EA'
export const TLO_NOCNE = '#0B0E14'
/** Najmniejszy kontrast akcentu z tłem strony (WCAG 1.4.11, elementy interfejsu). */
export const MIN_KONTRAST_TLA = 3

export type MotywSklepu = 'jasny' | 'nocny'

export interface AkcentNaTle {
  motyw: MotywSklepu
  tlo: string
  /** Kontrast akcentu z tłem, zaokrąglony do dwóch miejsc. */
  kontrast: number
  wystarczajacy: boolean
}

/** Kontrast akcentu z tłem strony w obu motywach (klient przełącza motyw sam, w stopce). */
export function akcentNaTlach(akcent: string): AkcentNaTle[] {
  return (
    [
      ['jasny', TLO_JASNE],
      ['nocny', TLO_NOCNE],
    ] as const
  ).map(([motyw, tlo]) => {
    const k = kontrast(akcent, tlo)
    return { motyw, tlo, kontrast: Math.round(k * 100) / 100, wystarczajacy: k >= MIN_KONTRAST_TLA }
  })
}

export interface OcenaAkcentu {
  tekst: TekstNaAkcencie
  tla: AkcentNaTle[]
  /** Kolor z gotowej piątki (docs/KIERUNEK.md). */
  gotowy: boolean
  /** Motywy, w których własny kolor zlewa się z tłem (dla gotowych zawsze puste). */
  slabeTla: AkcentNaTle[]
  /** Czy sklep może użyć tego koloru: czytelny tekst i — dla własnego koloru — 3:1 do obu teł. */
  dopuszczalny: boolean
}

/**
 * Pełna ocena akcentu dla panelu (walidacja, podgląd) i witryny (zapas na kolor domyślny).
 *
 * Warunek tła dotyczy tylko kolorów własnych. Gotowa piątka ma w motywie nocnym ponad 3:1, ale
 * w jasnym cztery z pięciu kolorów mają mniej (żółty 1,41:1) — to zatwierdzona paleta, w której
 * elementy wymagające 3:1 (obwódka wybranej próbki) dostają w tokenach osobny, ciemniejszy
 * `--pierscien`. Własny kolor takiej pary nie ma, więc musi sam odcinać się od tła w obu motywach.
 */
export function ocenAkcent(akcent: string): OcenaAkcentu {
  const hex = akcent.trim().toUpperCase()
  const tekst = tekstNaAkcencie(hex)
  const tla = akcentNaTlach(hex)
  const gotowy = AKCENTY.some((a) => a.hex === hex)
  const slabeTla = gotowy ? [] : tla.filter((t) => !t.wystarczajacy)
  return {
    tekst,
    tla,
    gotowy,
    slabeTla,
    dopuszczalny: WZOR_HEX.test(hex) && tekst.wystarczajacy && slabeTla.length === 0,
  }
}

/** Dobiera kolor tekstu na akcencie z kontrastu, nie na oko (docs/KIERUNEK.md). */
export function tekstNaAkcencie(akcent: string): TekstNaAkcencie {
  const zTuszem = kontrast(akcent, TUSZ)
  const zBiela = kontrast(akcent, BIEL)
  const lepszy = zTuszem >= zBiela ? { kolor: TUSZ, k: zTuszem } : { kolor: BIEL, k: zBiela }
  return {
    kolor: lepszy.kolor,
    kontrast: Math.round(lepszy.k * 100) / 100,
    wystarczajacy: lepszy.k >= MIN_KONTRAST,
  }
}
