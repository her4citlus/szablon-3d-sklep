// @vitest-environment node
/**
 * Metadane strony produktu (tytuł, opis, obraz przy udostępnianiu) z zakładki SEO w panelu, gdy
 * sprzedawca ją wypełnił; w przeciwnym razie nazwa, krótki opis i pierwsze zdjęcie produktu.
 */
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { metadaneProduktu } from '@/lib/sklep/metadane'
import { seoZDokumentu } from '@/lib/sklep/mapowanie'
import { zapytajProdukt } from '@/lib/sklep/zapytania'
import type { Produkt } from '@/lib/sklep/typy'
import type { Media, Product } from '@/payload-types'
import { payloadTestowy } from '../helpers/zamowienia'

const zdjecie = (url: string, alt = '') => ({
  url,
  alt,
  szerokosc: 800,
  wysokosc: 800,
  kolorId: null,
})

const produkt = (zmiany: Partial<Produkt> = {}): Produkt =>
  ({
    nazwa: 'Wazon Spirala',
    slug: 'wazon-spirala',
    krotkiOpis: 'Wazon drukowany spiralą.',
    opis: ['Pierwszy akapit opisu.'],
    zdjecia: [zdjecie('/api/media/file/wazon-1.webp', 'Wazon na stole')],
    seo: { tytul: null, opis: null, obraz: null },
    ...zmiany,
  }) as Produkt

describe('metadaneProduktu', () => {
  it('bez zakładki SEO: nazwa, krótki opis i pierwsze zdjęcie', () => {
    const m = metadaneProduktu(produkt())
    expect(m.title).toBe('Wazon Spirala')
    expect(m.description).toBe('Wazon drukowany spiralą.')
    expect(m.alternates?.canonical).toBe('/produkt/wazon-spirala')
    expect(m.openGraph).toMatchObject({
      title: 'Wazon Spirala',
      description: 'Wazon drukowany spiralą.',
      url: '/produkt/wazon-spirala',
      images: [{ url: '/api/media/file/wazon-1.webp', alt: 'Wazon na stole' }],
    })
  })

  it('bez krótkiego opisu: pierwszy akapit opisu; bez zdjęć: bez obrazu', () => {
    const m = metadaneProduktu(produkt({ krotkiOpis: null, zdjecia: [] }))
    expect(m.description).toBe('Pierwszy akapit opisu.')
    expect(m.openGraph?.images).toBeUndefined()
  })

  it('wypełniona zakładka SEO wygrywa z danymi produktu', () => {
    const m = metadaneProduktu(
      produkt({
        seo: {
          tytul: 'Wazon na suche kwiaty',
          opis: 'Ręcznie drukowany wazon w pięciu kolorach.',
          obraz: zdjecie('/api/media/file/wazon-og.webp', 'Wazon w słońcu'),
        },
      }),
    )
    expect(m.title).toBe('Wazon na suche kwiaty')
    expect(m.description).toBe('Ręcznie drukowany wazon w pięciu kolorach.')
    expect(m.openGraph).toMatchObject({
      title: 'Wazon na suche kwiaty',
      description: 'Ręcznie drukowany wazon w pięciu kolorach.',
      images: [{ url: '/api/media/file/wazon-og.webp', alt: 'Wazon w słońcu' }],
    })
  })

  it('obraz SEO bez opisu alternatywnego dostaje nazwę produktu', () => {
    const m = metadaneProduktu(
      produkt({ seo: { tytul: null, opis: null, obraz: zdjecie('/api/media/file/og.webp') } }),
    )
    expect(m.title).toBe('Wazon Spirala')
    expect(m.openGraph?.images).toEqual([{ url: '/api/media/file/og.webp', alt: 'Wazon Spirala' }])
  })
})

describe('seoZDokumentu', () => {
  it('puste i same spacje to brak wartości; obraz tylko jako pobrany dokument', () => {
    expect(seoZDokumentu(undefined)).toEqual({ tytul: null, opis: null, obraz: null })
    expect(seoZDokumentu({ title: '  ', description: '', image: 12 })).toEqual({
      tytul: null,
      opis: null,
      obraz: null,
    })
    const media = { url: '/api/media/file/og.webp', alt: 'Opis', width: 1200, height: 630 } as Media
    expect(
      seoZDokumentu({ title: ' Tytuł ', description: ' Opis ', image: media } as Product['meta']),
    ).toEqual({
      tytul: 'Tytuł',
      opis: 'Opis',
      obraz: {
        url: '/api/media/file/og.webp',
        alt: 'Opis',
        szerokosc: 1200,
        wysokosc: 630,
        kolorId: null,
      },
    })
  })
})

describe('zapytajProdukt — pola SEO z bazy', () => {
  let payload: Payload
  let id: number
  let przed: Product['meta']

  beforeAll(async () => {
    payload = await payloadTestowy()
    const { docs } = await payload.find({
      collection: 'products',
      where: { slug: { equals: 'brelok-hex' } },
      depth: 0,
      limit: 1,
      overrideAccess: true,
    })
    id = docs[0]!.id
    przed = docs[0]!.meta
  })

  afterAll(async () => {
    await payload.update({
      collection: 'products',
      id,
      data: {
        meta: {
          ...przed,
          image: typeof przed?.image === 'object' ? przed?.image?.id : przed?.image,
        },
      },
      overrideAccess: true,
    })
  })

  it('tytuł i opis z zakładki SEO trafiają do produktu witryny', async () => {
    await payload.update({
      collection: 'products',
      id,
      data: {
        meta: { title: 'Brelok na klucze z PLA', description: 'Lekki brelok w siedmiu kolorach.' },
      },
      overrideAccess: true,
    })
    const wynik = await zapytajProdukt(payload, 'brelok-hex')
    expect(wynik?.seo.tytul).toBe('Brelok na klucze z PLA')
    expect(wynik?.seo.opis).toBe('Lekki brelok w siedmiu kolorach.')
    expect(metadaneProduktu(wynik!).title).toBe('Brelok na klucze z PLA')
  })
})
