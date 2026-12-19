/**
 * Zapytania do Local API Payload bez cache. Uruchamiane z uprawnieniami gościa
 * (`overrideAccess: false`), więc zwracają tylko to, co wolno zobaczyć publicznie
 * (opublikowane produkty i warianty). Wersje z cache: `./index.ts`.
 */
import type { Payload, Sort, Where } from 'payload'

import type { Product, Variant } from '@/payload-types'

import { tekstNaAkcencie } from './kontrast'
import { ustawieniaNapisu } from './napis'
import { MIN_DNI_NA_ODSTAPIENIE } from './stale'
import { tresciZUstawien } from './tresci'
import {
  akapityZRichText,
  model3dZDokumentu,
  produktSkrot,
  rozmiarySposrodWariantow,
  type SlownikOpcji,
  seoZDokumentu,
  wariantZDokumentu,
} from './mapowanie'
import type {
  Dostawy,
  FiltryProduktow,
  Kategoria,
  Motyw,
  Produkt,
  ProduktSkrot,
  Pytanie,
  Sortowanie,
  Ustawienia,
} from './typy'

const PUBLICZNIE = { overrideAccess: false, draft: false } as const

const SORTOWANIE: Record<Sortowanie, Sort> = {
  domyslnie: 'createdAt',
  nowosci: '-createdAt',
  'cena-rosnaco': 'priceInPLN',
  'cena-malejaco': '-priceInPLN',
  nazwa: 'title',
}

export async function zapytajUstawienia(payload: Payload): Promise<Ustawienia> {
  // depth 1: logo przychodzi jako dokument z adresem pliku.
  const u = await payload.findGlobal({ slug: 'ustawienia-sklepu', depth: 1, ...PUBLICZNIE })
  const logo = u.logo && typeof u.logo === 'object' ? u.logo : null
  const nazwaSprzedawcy = u.sprzedawca?.nazwa?.trim()
  return {
    nazwa: u.nazwa,
    podpis: u.podpis ?? null,
    opis: u.opis ?? null,
    motyw: (u.motyw ?? 'jasny') as Motyw,
    akcent: u.akcent,
    naAkcencie: tekstNaAkcencie(u.akcent).kolor,
    email: u.email ?? null,
    telefon: u.telefon?.trim() || null,
    logo: logo?.url
      ? {
          url: logo.url,
          alt: logo.alt || u.nazwa,
          szerokosc: logo.width ?? null,
          wysokosc: logo.height ?? null,
        }
      : null,
    sprzedawca: nazwaSprzedawcy
      ? {
          nazwa: nazwaSprzedawcy,
          nip: u.sprzedawca?.nip?.replace(/[^0-9]/g, '') || null,
          ulica: u.sprzedawca?.ulica?.trim() || null,
          kodPocztowy: u.sprzedawca?.kodPocztowy?.trim() || null,
          miasto: u.sprzedawca?.miasto?.trim() || null,
        }
      : null,
    discord: u.discord || null,
    instagram: u.instagram || null,
    czasRealizacji: { odDni: u.czasRealizacji.odDni, doDni: u.czasRealizacji.doDni },
    darmowaDostawaOdGroszy: u.darmowaDostawaOdGroszy ?? null,
    czasOdpowiedzi: u.czasOdpowiedzi?.trim() || null,
    zwroty: {
      dniNaOdstapienie: Math.max(MIN_DNI_NA_ODSTAPIENIE, u.zwroty?.dniNaOdstapienie ?? 0),
      kosztOdeslania: u.zwroty?.kosztOdeslania === 'sprzedawca' ? 'sprzedawca' : 'klient',
      adres: u.zwroty?.adres?.trim() || null,
      obowiazujeOd: u.zwroty?.obowiazujeOd || null,
    },
    tresci: tresciZUstawien(u.tresci),
  }
}

export async function zapytajKategorie(payload: Payload): Promise<Kategoria[]> {
  const wynik = await payload.find({
    collection: 'categories',
    depth: 0,
    limit: 0,
    pagination: false,
    sort: ['kolejnosc', 'title'],
    ...PUBLICZNIE,
  })
  return wynik.docs.map((k) => ({ id: k.id, slug: k.slug, nazwa: k.title, opis: k.opis ?? null }))
}

export async function zapytajSlownikOpcji(payload: Payload): Promise<SlownikOpcji> {
  const [opcje, typy] = await Promise.all([
    payload.find({
      collection: 'variantOptions',
      depth: 0,
      limit: 0,
      pagination: false,
      ...PUBLICZNIE,
    }),
    payload.find({
      collection: 'variantTypes',
      depth: 0,
      limit: 0,
      pagination: false,
      ...PUBLICZNIE,
    }),
  ])
  return {
    opcje: new Map(opcje.docs.map((o) => [o.id, o])),
    typy: new Map(typy.docs.map((t) => [t.id, t.name])),
  }
}

async function zapytajWarianty(
  payload: Payload,
  produktyId: number[],
): Promise<Map<number, Variant[]>> {
  const mapa = new Map<number, Variant[]>()
  if (produktyId.length === 0) return mapa
  const wynik = await payload.find({
    collection: 'variants',
    depth: 0,
    limit: 0,
    pagination: false,
    sort: 'id',
    where: { product: { in: produktyId } },
    ...PUBLICZNIE,
  })
  for (const w of wynik.docs) {
    const produktId = typeof w.product === 'object' ? w.product.id : w.product
    mapa.set(produktId, [...(mapa.get(produktId) ?? []), w])
  }
  return mapa
}

function warunekProduktow(filtry: FiltryProduktow, kategoriaId: number | null): Where {
  const warunki: Where[] = []
  if (kategoriaId != null) warunki.push({ categories: { in: [kategoriaId] } })
  if (filtry.material) warunki.push({ material: { equals: filtry.material } })
  const fraza = filtry.szukaj?.trim()
  if (fraza) {
    // Slug łapie potoczne zapisy nazwy („hex” → Brelok Heks, brelok-hex); odstępy jak w slugu.
    const frazaSlugu = fraza.replace(/\s+/g, '-')
    warunki.push({
      or: [
        { title: { like: fraza } },
        { krotkiOpis: { like: fraza } },
        { slug: { like: frazaSlugu } },
      ],
    })
  }
  return warunki.length > 0 ? { and: warunki } : {}
}

export async function zapytajProdukty(
  payload: Payload,
  filtry: FiltryProduktow = {},
): Promise<ProduktSkrot[]> {
  let kategoriaId: number | null = null
  if (filtry.kategoria) {
    const kategorie = await payload.find({
      collection: 'categories',
      depth: 0,
      limit: 1,
      where: { slug: { equals: filtry.kategoria } },
      ...PUBLICZNIE,
    })
    const znaleziona = kategorie.docs[0]
    if (!znaleziona) return []
    kategoriaId = znaleziona.id
  }

  const sortuj = SORTOWANIE[filtry.sortuj ?? 'domyslnie'] ?? SORTOWANIE.domyslnie
  const [produkty, slownik] = await Promise.all([
    payload.find({
      collection: 'products',
      depth: 1,
      limit: 0,
      pagination: false,
      sort: sortuj,
      where: warunekProduktow(filtry, kategoriaId),
      joins: { variants: false },
      ...PUBLICZNIE,
    }),
    zapytajSlownikOpcji(payload),
  ])
  const warianty = await zapytajWarianty(
    payload,
    produkty.docs.map((p) => p.id),
  )
  return produkty.docs.map((p) => produktSkrot(p, warianty.get(p.id) ?? [], slownik))
}

export async function zapytajProdukt(payload: Payload, slug: string): Promise<Produkt | null> {
  const [wynik, slownik] = await Promise.all([
    payload.find({
      collection: 'products',
      depth: 1,
      limit: 1,
      where: { slug: { equals: slug } },
      joins: { variants: false },
      ...PUBLICZNIE,
    }),
    zapytajSlownikOpcji(payload),
  ])
  const produkt: Product | undefined = wynik.docs[0]
  if (!produkt) return null

  const warianty = (await zapytajWarianty(payload, [produkt.id])).get(produkt.id) ?? []
  const skrot = produktSkrot(produkt, warianty, slownik)
  return {
    ...skrot,
    opis: akapityZRichText(produkt.description),
    wagaG: produkt.wagaG ?? null,
    czasDrukuH: produkt.czasDrukuH ?? null,
    warstwaMm: produkt.warstwaMm ?? null,
    rozmiary: rozmiarySposrodWariantow(warianty, slownik),
    warianty: warianty.map((w) => wariantZDokumentu(w, slownik, skrot.cenaBazowaGrosze)),
    model3d: model3dZDokumentu(produkt.model3d),
    seo: seoZDokumentu(produkt.meta),
    napis: ustawieniaNapisu(produkt.wlasnyNapis),
  }
}

export async function zapytajDostawy(payload: Payload): Promise<Dostawy> {
  const [metody, ustawienia] = await Promise.all([
    payload.find({
      collection: 'dostawy',
      depth: 0,
      limit: 0,
      pagination: false,
      sort: ['kolejnosc', 'cenaGrosze'],
      ...PUBLICZNIE,
    }),
    payload.findGlobal({ slug: 'ustawienia-sklepu', depth: 0, ...PUBLICZNIE }),
  ])
  return {
    metody: metody.docs.map((d) => ({
      id: d.klucz,
      nazwa: d.nazwa,
      cenaGrosze: d.cenaGrosze,
      czas: d.czas,
      miejsce: d.miejsce?.trim() || null,
      wymagaPunktu: Boolean(d.wymagaPunktu),
    })),
    darmowaOdGroszy: ustawienia.darmowaDostawaOdGroszy ?? null,
  }
}

export async function zapytajPytania(payload: Payload): Promise<Pytanie[]> {
  const wynik = await payload.find({
    collection: 'pytania',
    depth: 0,
    limit: 0,
    pagination: false,
    sort: 'kolejnosc',
    ...PUBLICZNIE,
  })
  return wynik.docs.map((p) => ({ id: p.id, pytanie: p.pytanie, odpowiedz: p.odpowiedz }))
}
