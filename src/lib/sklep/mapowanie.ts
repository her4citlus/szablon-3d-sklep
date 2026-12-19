/**
 * Zamiana dokumentów Payload na proste typy z `typy.ts`. Tylko czyste funkcje, bez dostępu do bazy.
 */
import type { Category, Media, Modele3D, Product, Variant, VariantOption } from '@/payload-types'

import { sciezkaPliku } from './adres'
import { TYP_WARIANTU_KOLOR, TYP_WARIANTU_ROZMIAR } from './stale'
import type { KolorFilamentu, ProduktSkrot, Rozmiar, SeoProduktu, Wariant, Zdjecie } from './typy'

/** Słowniki opcji wariantów, pobierane raz na zapytanie. */
export interface SlownikOpcji {
  /** id opcji → opcja */
  opcje: Map<number, VariantOption>
  /** id typu wariantu → nazwa typu ("kolor" | "rozmiar" | inna) */
  typy: Map<number, string>
}

const idZ = (wartosc: number | { id: number } | null | undefined): number | null =>
  wartosc == null ? null : typeof wartosc === 'object' ? wartosc.id : wartosc

type WezelLexical = { type?: string; text?: string; children?: WezelLexical[] }

function tekstWezla(wezel: WezelLexical): string {
  if (typeof wezel.text === 'string') return wezel.text
  if (wezel.type === 'linebreak') return '\n'
  return (wezel.children ?? []).map(tekstWezla).join('')
}

/** Rich text (Lexical) → lista akapitów czystego tekstu. */
export function akapityZRichText(opis: Product['description']): string[] {
  const dzieci = (opis?.root?.children ?? []) as WezelLexical[]
  return dzieci
    .map(tekstWezla)
    .map((t) => t.trim())
    .filter((t) => t.length > 0)
}

/** Tekst → rich text (Lexical) z jednym akapitem na każdy blok oddzielony pustą linią. */
export function richTextZAkapitow(tekst: string): NonNullable<Product['description']> {
  const akapity = tekst
    .split(/\n\s*\n/)
    .map((a) => a.trim())
    .filter(Boolean)
  return {
    root: {
      type: 'root',
      direction: 'ltr',
      format: '',
      indent: 0,
      version: 1,
      children: akapity.map((a) => ({
        type: 'paragraph',
        version: 1,
        direction: 'ltr',
        format: '',
        indent: 0,
        textFormat: 0,
        children: [
          { type: 'text', version: 1, text: a, detail: 0, format: 0, mode: 'normal', style: '' },
        ],
      })),
    },
  }
}

export function zdjecieZMedia(media: Media, kolorId: string | null): Zdjecie | null {
  if (!media.url) return null
  return {
    url: sciezkaPliku(media.url),
    alt: media.alt,
    szerokosc: media.width ?? null,
    wysokosc: media.height ?? null,
    kolorId,
  }
}

const tekstLubNull = (wartosc: string | null | undefined): string | null => wartosc?.trim() || null

/** Zakładka SEO produktu; puste pola to `null` (witryna bierze wtedy nazwę, opis i zdjęcie). */
export function seoZDokumentu(meta: Product['meta']): SeoProduktu {
  const obraz = meta?.image
  return {
    tytul: tekstLubNull(meta?.title),
    opis: tekstLubNull(meta?.description),
    obraz: obraz && typeof obraz === 'object' ? zdjecieZMedia(obraz, null) : null,
  }
}

export function zdjeciaProduktu(produkt: Product, slownik: SlownikOpcji): Zdjecie[] {
  const wynik: Zdjecie[] = []
  for (const pozycja of produkt.gallery ?? []) {
    if (typeof pozycja.image !== 'object') continue
    const opcjaId = idZ(pozycja.variantOption as VariantOption | number | null)
    const kolorId = opcjaId != null ? (slownik.opcje.get(opcjaId)?.value ?? null) : null
    const zdjecie = zdjecieZMedia(pozycja.image, kolorId)
    if (zdjecie) wynik.push(zdjecie)
  }
  return wynik
}

export function model3dZDokumentu(
  model: Product['model3d'],
): { url: string; nazwaPliku: string } | null {
  if (!model || typeof model !== 'object') return null
  const m = model as Modele3D
  if (!m.url) return null
  return { url: sciezkaPliku(m.url), nazwaPliku: m.filename ?? '' }
}

function typOpcji(opcja: VariantOption, slownik: SlownikOpcji): string | undefined {
  const typId = idZ(opcja.variantType as number | { id: number })
  return typId == null ? undefined : slownik.typy.get(typId)
}

export function kolorZOpcji(opcja: VariantOption): KolorFilamentu {
  return {
    id: opcja.value,
    nazwa: opcja.label,
    hex: opcja.hex ?? '#000000',
    material: opcja.material ?? null,
    dostepny: !opcja.chwilowoBrak,
  }
}

export function rozmiarZOpcji(opcja: VariantOption): Rozmiar {
  return { id: opcja.value, nazwa: opcja.label, doplataGrosze: opcja.doplataGrosze ?? 0 }
}

/** Opcje wariantu rozdzielone na kolor i rozmiar. */
export function opcjeWariantu(
  wariant: Variant,
  slownik: SlownikOpcji,
): { kolor: VariantOption | null; rozmiar: VariantOption | null } {
  let kolor: VariantOption | null = null
  let rozmiar: VariantOption | null = null
  for (const wartosc of wariant.options) {
    const id = idZ(wartosc as number | VariantOption)
    const opcja = id != null ? slownik.opcje.get(id) : undefined
    if (!opcja) continue
    const typ = typOpcji(opcja, slownik)
    if (typ === TYP_WARIANTU_KOLOR) kolor = opcja
    if (typ === TYP_WARIANTU_ROZMIAR) rozmiar = opcja
  }
  return { kolor, rozmiar }
}

/** Unikalne opcje w kolejności pierwszego wystąpienia. */
function unikalne<T extends { id: string }>(lista: T[]): T[] {
  const widziane = new Set<string>()
  return lista.filter((e) => (widziane.has(e.id) ? false : (widziane.add(e.id), true)))
}

export function kolorySposrodWariantow(
  warianty: Variant[],
  slownik: SlownikOpcji,
): KolorFilamentu[] {
  const kolory = warianty
    .map((w) => opcjeWariantu(w, slownik).kolor)
    .filter((o): o is VariantOption => o !== null)
    .map(kolorZOpcji)
  return unikalne(kolory)
}

export function rozmiarySposrodWariantow(warianty: Variant[], slownik: SlownikOpcji): Rozmiar[] {
  const rozmiary = warianty
    .map((w) => opcjeWariantu(w, slownik).rozmiar)
    .filter((o): o is VariantOption => o !== null)
    .map(rozmiarZOpcji)
  return unikalne(rozmiary).sort((a, b) => a.doplataGrosze - b.doplataGrosze)
}

export function wariantZDokumentu(
  wariant: Variant,
  slownik: SlownikOpcji,
  cenaBazowa: number,
): Wariant {
  const { kolor, rozmiar } = opcjeWariantu(wariant, slownik)
  return {
    id: wariant.id,
    nazwa: wariant.title ?? '',
    kolorId: kolor?.value ?? null,
    rozmiarId: rozmiar?.value ?? null,
    cenaGrosze: wariant.priceInPLN ?? cenaBazowa + (rozmiar?.doplataGrosze ?? 0),
  }
}

export function produktSkrot(
  produkt: Product,
  warianty: Variant[],
  slownik: SlownikOpcji,
): ProduktSkrot {
  const cenaBazowa = produkt.priceInPLN ?? 0
  const kategoria = (produkt.categories ?? []).find((k): k is Category => typeof k === 'object')
  const ceny = warianty.map((w) => wariantZDokumentu(w, slownik, cenaBazowa).cenaGrosze)
  return {
    id: produkt.id,
    slug: produkt.slug,
    nazwa: produkt.title,
    kategoria: kategoria ? { slug: kategoria.slug, nazwa: kategoria.title } : null,
    cenaBazowaGrosze: cenaBazowa,
    cenaOdGroszy: ceny.length > 0 ? Math.min(...ceny) : cenaBazowa,
    maRozneCeny: new Set(ceny).size > 1,
    krotkiOpis: produkt.krotkiOpis ?? null,
    material: produkt.material ?? null,
    wymiaryMm: {
      szerokosc: produkt.wymiaryMm?.szerokosc ?? null,
      glebokosc: produkt.wymiaryMm?.glebokosc ?? null,
      wysokosc: produkt.wymiaryMm?.wysokosc ?? null,
    },
    nowosc: Boolean(produkt.nowosc),
    zdjecia: zdjeciaProduktu(produkt, slownik),
    kolory: kolorySposrodWariantow(warianty, slownik),
    dodano: produkt.createdAt,
  }
}
