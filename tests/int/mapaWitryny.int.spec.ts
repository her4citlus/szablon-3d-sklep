// @vitest-environment node
/**
 * Mapa witryny (`/sitemap.xml`): strona główna, katalog, kategorie, opublikowane produkty i strony
 * informacyjne; bez koszyka, konta i zamówień. `robots.txt` wskazuje mapę pod adresem sklepu.
 */
import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import robots from '@/app/robots'
import { STRONY_INFORMACYJNE, zapytajDaneMapy, zbudujMapeWitryny } from '@/lib/sklep/mapaWitryny'
import { regulyRobotow } from '@/lib/sklep/robots'
import { getServerSideURL } from '@/utilities/getURL'
import { payloadTestowy } from '../helpers/zamowienia'

const ZAKAZANE = [
  '/koszyk',
  '/konto',
  '/zamowienie',
  '/logowanie',
  '/rejestracja',
  '/admin',
  '/api',
]

describe('budowa mapy', () => {
  it('adres bazowy bez podwójnego ukośnika, kategorie i produkty zakodowane', () => {
    const mapa = zbudujMapeWitryny('https://sklep.example.pl/', {
      produkty: [{ slug: 'wazon-spirala', zmieniono: '2026-12-01T10:00:00.000Z' }],
      kategorie: [{ slug: 'na biurko' }],
    })
    const adresy = mapa.map((w) => w.url)
    expect(adresy).toContain('https://sklep.example.pl/')
    expect(adresy).toContain('https://sklep.example.pl/sklep')
    expect(adresy).toContain('https://sklep.example.pl/sklep?kategoria=na%20biurko')
    expect(adresy).toContain('https://sklep.example.pl/produkt/wazon-spirala')
    for (const strona of STRONY_INFORMACYJNE)
      expect(adresy).toContain(`https://sklep.example.pl${strona}`)
    expect(mapa.find((w) => w.url.endsWith('/wazon-spirala'))?.lastModified).toBe(
      '2026-12-01T10:00:00.000Z',
    )
    expect(adresy.some((a) => a.includes('//sklep.example.pl//'))).toBe(false)
  })
})

describe('mapa z bazy', () => {
  let payload: Payload

  beforeAll(async () => {
    payload = await payloadTestowy()
  })

  it('opublikowane produkty i kategorie, bez stron prywatnych', async () => {
    const dane = await zapytajDaneMapy(payload)
    const mapa = zbudujMapeWitryny(getServerSideURL(), dane)
    const adresy = mapa.map((w) => w.url)
    expect(adresy.every((a) => a.startsWith(getServerSideURL()))).toBe(true)
    expect(adresy).toContain(`${getServerSideURL()}/produkt/wazon-spirala`)
    expect(dane.kategorie.length).toBeGreaterThan(0)
    for (const sciezka of ZAKAZANE) {
      expect(adresy.some((a) => new URL(a).pathname.startsWith(sciezka))).toBe(false)
    }
    // Te same produkty, które widzi gość — szkice nie trafiają do mapy.
    const publiczne = await payload.find({
      collection: 'products',
      overrideAccess: false,
      draft: false,
      limit: 0,
      pagination: false,
      depth: 0,
      where: { _status: { equals: 'published' } },
    })
    expect(dane.produkty.map((p) => p.slug).sort()).toEqual(
      publiczne.docs.map((p) => p.slug).sort(),
    )
  })

  it('szkic produktu nie trafia do mapy', async () => {
    const {
      docs: [produkt],
    } = await payload.find({
      collection: 'products',
      where: { slug: { equals: 'podkladki-hex' } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    if (!produkt) throw new Error('Brak produktu podkladki-hex w bazie testowej.')
    await payload.update({
      collection: 'products',
      id: produkt.id,
      data: { _status: 'draft' },
      overrideAccess: true,
      context: { disableRevalidate: true },
    })
    try {
      const dane = await zapytajDaneMapy(payload)
      expect(dane.produkty.map((p) => p.slug)).not.toContain('podkladki-hex')
    } finally {
      await payload.update({
        collection: 'products',
        id: produkt.id,
        data: { _status: 'published' },
        overrideAccess: true,
        context: { disableRevalidate: true },
      })
    }
  })

  it('robots.txt wskazuje mapę i dalej blokuje konto i zamówienia', () => {
    const r = robots()
    expect(r.sitemap).toBe(`${getServerSideURL()}/sitemap.xml`)
    // Reguły zależą od adresu (src/lib/sklep/robots.ts): kopia lokalna zakrywa wszystko, więc
    // blokadę konta i zamówień sprawdzamy dla adresu publicznego.
    const publiczne = regulyRobotow('https://sklep.example.pl')
    const reguly = Array.isArray(publiczne) ? publiczne[0] : publiczne
    expect(reguly?.disallow).toEqual(expect.arrayContaining(['/konto', '/zamowienie']))
  })
})
