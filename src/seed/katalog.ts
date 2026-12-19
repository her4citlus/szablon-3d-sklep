/**
 * Zasilanie katalogu: kategorie, filamenty (opcje koloru), rozmiary, pliki, produkty i warianty.
 * Każda funkcja jest idempotentna: szuka rekordu po stałym kluczu i tworzy go albo aktualizuje.
 */
import path from 'node:path'
import type { Payload } from 'payload'

import { richTextZAkapitow } from '@/lib/sklep/mapowanie'
import { TYP_WARIANTU_KOLOR, TYP_WARIANTU_ROZMIAR } from '@/lib/sklep/stale'

import {
  type DaneSklepu,
  KATALOG_MODELI,
  KATALOG_ZDJEC,
  type ProduktJson,
  rozmiarPliku,
} from './dane'
import { rdzenPliku, trzonPliku } from './nazwyPlikow'

export const KONTEKST = { disableRevalidate: true }

type Id = number

export interface Slowniki {
  kategorie: Map<string, Id>
  typy: { kolor: Id; rozmiar: Id }
  /** id filamentu (np. "kreda") → id opcji wariantu */
  kolory: Map<string, Id>
  /** id filamentu → nazwa wyświetlana (np. "Kreda") */
  nazwyKolorow: Map<string, string>
}

/** Zdjęcie ujęcia 1 w danym kolorze (generuje narzedzia/modele_demo.py). */
export const plikZdjeciaKoloru = (slug: string, kolorId: string): string =>
  `${slug}--${kolorId}-1.webp`

/** Ujęcie 2, tylko w kolorze domyślnym. */
export const plikZdjeciaDodatkowego = (slug: string): string => `${slug}-2.webp`

async function znajdzId(
  payload: Payload,
  collection: 'categories' | 'variantTypes' | 'variantOptions' | 'products' | 'dostawy' | 'pytania',
  pole: string,
  wartosc: string,
): Promise<Id | null> {
  const wynik = await payload.find({
    collection,
    where: { [pole]: { equals: wartosc } },
    limit: 1,
    depth: 0,
    draft: true,
    context: KONTEKST,
  })
  return (wynik.docs[0]?.id as Id | undefined) ?? null
}

export async function zasilKategorie(payload: Payload, dane: DaneSklepu): Promise<Map<string, Id>> {
  const mapa = new Map<string, Id>()
  for (const [i, k] of dane.kategorie.entries()) {
    const data = { title: k.nazwa, slug: k.slug, opis: k.opis, kolejnosc: i + 1 }
    const id = await znajdzId(payload, 'categories', 'slug', k.slug)
    const doc = id
      ? await payload.update({ collection: 'categories', id, data, context: KONTEKST })
      : await payload.create({ collection: 'categories', data, context: KONTEKST })
    mapa.set(k.slug, doc.id)
  }
  return mapa
}

async function zasilTypWariantu(payload: Payload, name: string, label: string): Promise<Id> {
  const id = await znajdzId(payload, 'variantTypes', 'name', name)
  const doc = id
    ? await payload.update({ collection: 'variantTypes', id, data: { label }, context: KONTEKST })
    : await payload.create({ collection: 'variantTypes', data: { name, label }, context: KONTEKST })
  return doc.id
}

async function zasilOpcje(
  payload: Payload,
  variantType: Id,
  value: string,
  dane: { label: string; hex?: string; material?: string; doplataGrosze?: number },
): Promise<Id> {
  const id = await znajdzId(payload, 'variantOptions', 'value', value)
  const data = { ...dane, value, variantType }
  const doc = id
    ? await payload.update({ collection: 'variantOptions', id, data, context: KONTEKST })
    : await payload.create({ collection: 'variantOptions', data, context: KONTEKST })
  return doc.id
}

export async function zasilOpcjeKolorow(
  payload: Payload,
  dane: DaneSklepu,
): Promise<{ typy: Slowniki['typy']; kolory: Map<string, Id> }> {
  const kolor = await zasilTypWariantu(payload, TYP_WARIANTU_KOLOR, 'Kolor filamentu')
  const rozmiar = await zasilTypWariantu(payload, TYP_WARIANTU_ROZMIAR, 'Rozmiar')
  const kolory = new Map<string, Id>()
  for (const f of dane.filamenty) {
    kolory.set(
      f.id,
      await zasilOpcje(payload, kolor, f.id, { label: f.nazwa, hex: f.hex, material: f.material }),
    )
  }
  return { typy: { kolor, rozmiar }, kolory }
}

/**
 * Wgrywa plik do kolekcji upload; pomija, gdy ten sam plik (rdzeń nazwy + rozmiar) już jest.
 * Rdzeń, a nie dokładna nazwa: kopia zapisana przez Payload pod zmienioną nazwą (`-3`) też się
 * liczy, więc kolejne uruchomienie seeda nie dokłada następnej (`src/seed/nazwyPlikow.ts`).
 * Nadpisuje wyłącznie dokument o dokładnie tej nazwie: plik o tym samym rdzeniu, ale innej treści
 * może być zdjęciem sprzedawcy, więc wtedy seed tworzy nowy dokument zamiast podmieniać cudzy.
 */
export async function wgrajPlik(
  payload: Payload,
  collection: 'media' | 'modele3d',
  sciezka: string,
  data: Record<string, string>,
): Promise<Id | null> {
  const rozmiar = await rozmiarPliku(sciezka)
  const nazwa = path.basename(sciezka)
  if (rozmiar === null) {
    payload.logger.warn(`Brak pliku ${path.relative(process.cwd(), sciezka)} — pomijam.`)
    return null
  }
  const rdzen = rdzenPliku(nazwa)
  const { docs } = await payload.find({
    collection,
    where: { filename: { like: trzonPliku(nazwa) } },
    pagination: false,
    sort: 'id',
    depth: 0,
    context: KONTEKST,
  })
  const kandydaci = docs.filter((d) => d.filename && rdzenPliku(d.filename) === rdzen)
  const tenSam = kandydaci.find((d) => d.filesize === rozmiar)
  if (tenSam) return tenSam.id
  const doc = kandydaci.find((d) => d.filename === nazwa)
  if (doc) {
    const zmieniony = await payload.update({
      collection,
      id: doc.id,
      data,
      filePath: sciezka,
      overwriteExistingFiles: true,
      context: KONTEKST,
    })
    return zmieniony.id
  }
  const nowy = await payload.create({ collection, data, filePath: sciezka, context: KONTEKST })
  return nowy.id
}

async function zasilWarianty(payload: Payload, produktId: Id, kombinacje: Id[][]): Promise<number> {
  const istniejace = await payload.find({
    collection: 'variants',
    where: { product: { equals: produktId } },
    limit: 0,
    pagination: false,
    depth: 0,
    draft: true,
    context: KONTEKST,
  })
  const klucz = (opcje: (number | { id: number })[]) =>
    opcje
      .map((o) => (typeof o === 'object' ? o.id : o))
      .sort((a, b) => a - b)
      .join(',')
  const poKluczu = new Map(istniejace.docs.map((w) => [klucz(w.options), w]))
  const potrzebne = new Set(kombinacje.map(klucz))

  for (const w of istniejace.docs) {
    if (!potrzebne.has(klucz(w.options))) {
      await payload.delete({ collection: 'variants', id: w.id, context: KONTEKST })
    }
  }
  for (const opcje of kombinacje) {
    const data = {
      product: produktId,
      options: opcje,
      inventory: null,
      _status: 'published' as const,
    }
    const obecny = poKluczu.get(klucz(opcje))
    if (obecny) {
      await payload.update({ collection: 'variants', id: obecny.id, data, context: KONTEKST })
    } else {
      await payload.create({ collection: 'variants', data, context: KONTEKST })
    }
  }
  return kombinacje.length
}

async function zasilRozmiary(payload: Payload, typRozmiaru: Id, p: ProduktJson): Promise<Id[]> {
  const ids: Id[] = []
  for (const r of p.rozmiary) {
    ids.push(
      await zasilOpcje(payload, typRozmiaru, `${p.slug}-${r.id}`, {
        label: r.nazwa,
        doplataGrosze: r.doplataGrosze,
      }),
    )
  }
  return ids
}

function kombinacjeWariantow(kolory: Id[], rozmiary: Id[]): Id[][] {
  if (rozmiary.length === 0) return kolory.map((k) => [k])
  return kolory.flatMap((k) => rozmiary.map((r) => [k, r]))
}

type PozycjaGalerii = { image: Id; variantOption?: Id }

/**
 * Galeria: najpierw zdjęcie każdego koloru, powiązane z opcją wariantu tego koloru (witryna podmienia
 * zdjęcie po wyborze koloru), potem ujęcie 2 w kolorze domyślnym, bez powiązania.
 */
async function zasilGalerie(
  payload: Payload,
  p: ProduktJson,
  slowniki: Slowniki,
): Promise<PozycjaGalerii[]> {
  const galeria: PozycjaGalerii[] = []
  for (const kolor of p.kolory) {
    const nazwa = slowniki.nazwyKolorow.get(kolor) ?? kolor
    const image = await wgrajPlik(
      payload,
      'media',
      path.join(KATALOG_ZDJEC, plikZdjeciaKoloru(p.slug, kolor)),
      { alt: `${p.nazwa}, kolor ${nazwa}` },
    )
    if (image) galeria.push({ image, variantOption: slowniki.kolory.get(kolor) as Id })
  }
  const dodatkowe = await wgrajPlik(
    payload,
    'media',
    path.join(KATALOG_ZDJEC, plikZdjeciaDodatkowego(p.slug)),
    { alt: `${p.nazwa}, drugie ujęcie` },
  )
  if (dodatkowe) galeria.push({ image: dodatkowe })
  return galeria
}

export async function zasilProdukt(
  payload: Payload,
  p: ProduktJson,
  slowniki: Slowniki,
): Promise<{ warianty: number; zdjecia: number; model: boolean }> {
  const zdjecia = await zasilGalerie(payload, p, slowniki)
  const model3d = await wgrajPlik(payload, 'modele3d', path.join(KATALOG_MODELI, `${p.slug}.glb`), {
    opis: `Model 3D: ${p.nazwa}`,
  })

  const koloryId = p.kolory.map((k) => slowniki.kolory.get(k) as Id)
  const rozmiaryId = await zasilRozmiary(payload, slowniki.typy.rozmiar, p)
  const kategoria = slowniki.kategorie.get(p.kategoria) as Id
  const [szerokosc, glebokosc, wysokosc] = p.wymiaryMm
  const typy =
    rozmiaryId.length > 0 ? [slowniki.typy.kolor, slowniki.typy.rozmiar] : [slowniki.typy.kolor]

  const data = {
    title: p.nazwa,
    slug: p.slug,
    generateSlug: false,
    categories: [kategoria],
    krotkiOpis: p.krotko,
    description: richTextZAkapitow(p.opis),
    material: p.material,
    wymiaryMm: { szerokosc, glebokosc, wysokosc },
    wagaG: p.wagaG,
    czasDrukuH: p.czasDrukuH,
    warstwaMm: p.warstwaMm,
    nowosc: p.nowosc,
    wlasnyNapis: p.napis ? { wlaczony: true, ...p.napis } : { wlaczony: false },
    gallery: zdjecia,
    model3d,
    priceInPLNEnabled: true,
    priceInPLN: p.cenaGrosze,
    inventory: null,
    enableVariants: koloryId.length > 0,
    variantTypes: koloryId.length > 0 ? typy : [],
    meta: { title: p.nazwa, description: p.krotko, image: zdjecia[0]?.image ?? null },
    _status: 'published' as const,
  }
  const id = await znajdzId(payload, 'products', 'slug', p.slug)
  // Ceny wariantów liczymy niżej, więc pomijamy przeliczanie w hooku produktu.
  const kontekst = { ...KONTEKST, pominPrzeliczanieCen: true }
  const produkt = id
    ? await payload.update({ collection: 'products', id, data, context: kontekst })
    : await payload.create({ collection: 'products', data, context: kontekst })

  const warianty = await zasilWarianty(
    payload,
    produkt.id,
    kombinacjeWariantow(koloryId, rozmiaryId),
  )
  return { warianty, zdjecia: zdjecia.length, model: model3d !== null }
}
