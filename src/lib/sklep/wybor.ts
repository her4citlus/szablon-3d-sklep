/**
 * Wybór klienta na stronie produktu: zdjęcia pasujące do koloru i wariant dla pary kolor × rozmiar.
 * Czyste funkcje bez importów serwerowych — działają także w komponentach klienckich.
 */
import type { Produkt, Wariant, Zdjecie } from './typy'

export interface ZdjeciaKoloru {
  zdjecia: Zdjecie[]
  /** true, gdy zdjęcia pokazują dokładnie wybrany kolor; false, gdy to zdjęcia domyślne. */
  wKolorze: boolean
}

/**
 * Zdjęcia dla wybranego koloru. Kolejność prób: zdjęcia oznaczone tym kolorem, potem zdjęcia
 * domyślne, na końcu cała galeria.
 *
 * Zdjęcia bez przypisanego koloru pokazują produkt w kolorze domyślnym (pierwszym na liście).
 * Gdy podasz `kolorDomyslnyId`, dołączają więc do galerii tego koloru, a zdjęcia domyślne
 * zaczynają się od zdjęć oznaczonych kolorem domyślnym.
 */
export function zdjeciaDlaKoloru(
  zdjecia: Zdjecie[],
  kolorId: string | null,
  kolorDomyslnyId: string | null = null,
): ZdjeciaKoloru {
  const bezKoloru = zdjecia.filter((z) => z.kolorId === null)
  if (kolorId) {
    const wKolorze = zdjecia.filter((z) => z.kolorId === kolorId)
    if (wKolorze.length > 0) {
      const czyDomyslny = kolorId === kolorDomyslnyId
      return { zdjecia: czyDomyslny ? [...wKolorze, ...bezKoloru] : wKolorze, wKolorze: true }
    }
  }
  const domyslne = kolorDomyslnyId
    ? [...zdjecia.filter((z) => z.kolorId === kolorDomyslnyId), ...bezKoloru]
    : bezKoloru
  return { zdjecia: domyslne.length > 0 ? domyslne : zdjecia, wKolorze: false }
}

/** Jasność koloru #RRGGBB w skali 0–1 (ważona suma kanałów, bez korekcji gamma). */
function jasnosc(hex: string): number {
  const kanal = (od: number) => Number.parseInt(hex.slice(od, od + 2), 16) / 255
  return 0.2126 * kanal(1) + 0.7152 * kanal(3) + 0.0722 * kanal(5)
}

/**
 * Najjaśniejszy kolor z listy. Na plamie akcentu na stronie głównej jasny model odcina się
 * od każdego z akcentów sklepu, a np. terakota na pomarańczu ginie.
 */
export function najjasniejszyKolor<K extends { hex: string }>(kolory: K[]): K | null {
  return kolory.reduce<K | null>(
    (najjasniejszy, kolor) =>
      najjasniejszy === null || jasnosc(kolor.hex) > jasnosc(najjasniejszy.hex) ? kolor : najjasniejszy,
    null,
  )
}

/**
 * Kolor zaznaczony po wejściu na stronę: ten z adresu, jeśli jest dostępny; inaczej pierwszy
 * dostępny. Kolor oznaczony „chwilowo brak” trafia tu tylko wtedy, gdy żaden nie jest dostępny.
 */
export function kolorNaPoczatek<K extends { id: string; dostepny: boolean }>(
  kolory: K[],
  zadanyId: string | null = null,
): K | null {
  const dostepne = kolory.filter((k) => k.dostepny)
  return dostepne.find((k) => k.id === zadanyId) ?? dostepne[0] ?? kolory[0] ?? null
}

/** Wariant dla pary kolor × rozmiar albo null, gdy takiej kombinacji nie ma w sprzedaży. */
export function znajdzWariant(
  warianty: Wariant[],
  kolorId: string | null,
  rozmiarId: string | null,
): Wariant | null {
  return warianty.find((w) => w.kolorId === kolorId && w.rozmiarId === rozmiarId) ?? null
}

/** Cena sztuki dla wyboru: cena wariantu, a gdy produkt nie ma wariantów — cena bazowa. */
export function cenaWyboru(
  produkt: Pick<Produkt, 'warianty' | 'cenaBazowaGrosze'>,
  kolorId: string | null,
  rozmiarId: string | null,
): number {
  return znajdzWariant(produkt.warianty, kolorId, rozmiarId)?.cenaGrosze ?? produkt.cenaBazowaGrosze
}

/**
 * Opis alternatywny zdjęcia: wpis z panelu, a gdy pusty — nazwa produktu z kolorem na zdjęciu.
 * Zdjęcie bez przypisanego koloru pokazuje kolor domyślny (jak w `zdjeciaDlaKoloru`); gdy koloru
 * nie da się ustalić, zostaje sama nazwa.
 */
export function altZdjecia(
  zdjecie: Pick<Zdjecie, 'alt' | 'kolorId'>,
  nazwaProduktu: string,
  kolory: { id: string; nazwa: string }[],
  kolorDomyslnyId: string | null = null,
): string {
  const wpis = zdjecie.alt.trim()
  if (wpis) return wpis
  const kolorId = zdjecie.kolorId ?? kolorDomyslnyId
  const kolor = kolorId ? kolory.find((k) => k.id === kolorId) : undefined
  return kolor ? `${nazwaProduktu}, kolor ${kolor.nazwa}` : nazwaProduktu
}
