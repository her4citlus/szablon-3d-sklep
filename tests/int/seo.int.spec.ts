// @vitest-environment node
/**
 * SEO bez bazy: robots.txt, przycinanie opisu meta, dane strukturalne (produkt, okruszki,
 * organizacja, witryna, pytania) i zapasowy opis alternatywny zdjęć.
 */
import { describe, expect, it } from 'vitest'

import {
  bezpiecznyJson,
  jsonLdOkruszkowProduktu,
  jsonLdOrganizacji,
  jsonLdProduktu,
  jsonLdPytan,
  jsonLdWitryny,
  profileSpolecznosciowe,
} from '@/lib/sklep/jsonld'
import { MAKS_DLUGOSC_OPISU, metadaneProduktu, przytnijOpis } from '@/lib/sklep/metadane'
import { regulyRobotow } from '@/lib/sklep/robots'
import type { KolorFilamentu, Produkt } from '@/lib/sklep/typy'
import { altZdjecia } from '@/lib/sklep/wybor'

const BAZA = 'https://sklep.example/'

const kolor = (id: string, nazwa: string, dostepny = true): KolorFilamentu => ({
  id,
  nazwa,
  hex: '#123456',
  material: null,
  dostepny,
})

const produkt = (zmiany: Partial<Produkt> = {}): Produkt => ({
  id: 1,
  slug: 'wazon-spirala',
  nazwa: 'Wazon Spirala',
  kategoria: { slug: 'do-domu', nazwa: 'Do domu' },
  cenaBazowaGrosze: 8900,
  cenaOdGroszy: 8900,
  maRozneCeny: true,
  krotkiOpis: 'Wazon drukowany spiralą.',
  material: 'PLA mat',
  wymiaryMm: { szerokosc: null, glebokosc: null, wysokosc: null },
  nowosc: false,
  zdjecia: [
    { url: '/api/media/file/w-1.webp', alt: '', szerokosc: 800, wysokosc: 800, kolorId: null },
  ],
  kolory: [kolor('terakota', 'Terakota'), kolor('szalwia', 'Szałwia', false)],
  dodano: '2026-01-01T00:00:00.000Z',
  opis: ['Pierwszy akapit.'],
  wagaG: null,
  czasDrukuH: null,
  warstwaMm: null,
  rozmiary: [{ id: 'l', nazwa: '24 cm', doplataGrosze: 3000 }],
  warianty: [
    { id: 11, nazwa: 'Terakota — 24 cm', kolorId: 'terakota', rozmiarId: 'l', cenaGrosze: 11900 },
    { id: 12, nazwa: 'Szałwia — 24 cm', kolorId: 'szalwia', rozmiarId: 'l', cenaGrosze: 11900 },
  ],
  model3d: null,
  napis: null,
  seo: { tytul: null, opis: null, obraz: null },
  ...zmiany,
})

describe('robots.txt', () => {
  it('sklep pod publicznym adresem: zdjęcia spod /api/media/file/ dozwolone, reszta /api nie', () => {
    const [regula] = regulyRobotow('https://sklep.example') as {
      allow: string[]
      disallow: string[]
    }[]
    expect(regula.allow).toEqual(['/', '/api/media/file/'])
    expect(regula.disallow).toContain('/api')
    expect(regula.disallow).toContain('/admin')
    expect(regula.disallow).not.toContain('/')
  })

  it('kopia lokalna (localhost, 127.0.0.1) zakazuje całości', () => {
    for (const adres of ['http://localhost:3210', 'http://127.0.0.1:3222', 'http://[::1]:3000']) {
      expect(regulyRobotow(adres)).toEqual([{ userAgent: '*', disallow: '/' }])
    }
  })
})

describe('przytnijOpis', () => {
  it('krótki tekst zostaje bez zmian (poza zwinięciem spacji)', () => {
    expect(przytnijOpis('  Wazon   drukowany\nspiralą. ')).toBe('Wazon drukowany spiralą.')
  })

  it('długi tekst tnie na granicy słowa, z wielokropkiem, w limicie znaków', () => {
    const tekst = 'Słowo '.repeat(60)
    const wynik = przytnijOpis(tekst)
    expect(wynik.length).toBeLessThanOrEqual(MAKS_DLUGOSC_OPISU)
    expect(wynik.endsWith('Słowo…')).toBe(true)
  })

  it('nie zostawia przecinka przed wielokropkiem i nie tnie słowa', () => {
    expect(przytnijOpis('Ala ma kota, psa i rybki', 16)).toBe('Ala ma kota…')
    expect(przytnijOpis('abc defghij', 8)).toBe('abc…')
  })

  it('jedno długie słowo tnie w środku, w limicie', () => {
    expect(przytnijOpis('x'.repeat(20), 10)).toBe(`${'x'.repeat(9)}…`)
  })

  it('opis produktu w metadanych jest przycięty, a openGraph ma nazwę sklepu, język i typ', () => {
    const m = metadaneProduktu(produkt({ krotkiOpis: 'Długi opis. '.repeat(30) }), 'Warstwa')
    expect((m.description ?? '').length).toBeLessThanOrEqual(MAKS_DLUGOSC_OPISU)
    expect(m.openGraph).toMatchObject({ siteName: 'Warstwa', locale: 'pl_PL', type: 'website' })
  })
})

describe('jsonLdProduktu', () => {
  it('dostępność z obsługiwanego słownika, stan nowy, sprzedawca i oferta na wariant', () => {
    const dane = jsonLdProduktu(produkt(), { nazwa: 'Warstwa' }, BAZA)
    const oferty = dane.offers as Record<string, unknown>
    expect(oferty).toMatchObject({
      '@type': 'AggregateOffer',
      availability: 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/NewCondition',
      seller: { '@type': 'Organization', name: 'Warstwa' },
    })
    expect(JSON.stringify(dane)).not.toContain('MadeToOrder')
    expect(oferty.offers).toEqual([
      expect.objectContaining({
        '@type': 'Offer',
        sku: '11',
        price: '119.00',
        availability: 'https://schema.org/InStock',
        url: 'https://sklep.example/produkt/wazon-spirala?kolor=terakota&rozmiar=l',
      }),
      // Kolor „chwilowo brak” — ta oferta jest niedostępna.
      expect.objectContaining({ sku: '12', availability: 'https://schema.org/OutOfStock' }),
    ])
  })

  it('wszystkie kolory „chwilowo brak” dają OutOfStock', () => {
    const dane = jsonLdProduktu(
      produkt({ kolory: [kolor('terakota', 'Terakota', false)] }),
      { nazwa: 'Warstwa' },
      BAZA,
    )
    expect((dane.offers as Record<string, unknown>).availability).toBe(
      'https://schema.org/OutOfStock',
    )
  })

  it('bez zdjęć nie ma pola image; bez wariantów nie ma listy ofert', () => {
    const dane = jsonLdProduktu(produkt({ zdjecia: [], warianty: [] }), { nazwa: 'Warstwa' }, BAZA)
    expect(dane).not.toHaveProperty('image')
    expect(dane.offers).not.toHaveProperty('offers')
    expect(dane.offers).toMatchObject({ lowPrice: '89.00', offerCount: 1 })
  })
})

describe('pozostałe bloki JSON-LD', () => {
  it('okruszki: strona główna → sklep → kategoria → produkt', () => {
    const dane = jsonLdOkruszkowProduktu(produkt(), BAZA)
    expect(dane['@type']).toBe('BreadcrumbList')
    expect(dane.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Strona główna', item: 'https://sklep.example/' },
      { '@type': 'ListItem', position: 2, name: 'Sklep', item: 'https://sklep.example/sklep' },
      {
        '@type': 'ListItem',
        position: 3,
        name: 'Do domu',
        item: 'https://sklep.example/sklep?kategoria=do-domu',
      },
      {
        '@type': 'ListItem',
        position: 4,
        name: 'Wazon Spirala',
        item: 'https://sklep.example/produkt/wazon-spirala',
      },
    ])
    const bezKategorii = jsonLdOkruszkowProduktu(produkt({ kategoria: null }), BAZA)
    expect(bezKategorii.itemListElement).toHaveLength(3)
  })

  it('organizacja: nazwa, e-mail i profile tylko z poprawnych wpisów', () => {
    const dane = jsonLdOrganizacji(
      {
        nazwa: 'Warstwa',
        email: 'kontakt@sklep.example',
        discord: 'https://discord.gg/abc',
        instagram: '@warstwa.druk',
      },
      BAZA,
    )
    expect(dane).toMatchObject({
      '@type': 'Organization',
      name: 'Warstwa',
      url: 'https://sklep.example/',
      email: 'kontakt@sklep.example',
      sameAs: ['https://discord.gg/abc', 'https://www.instagram.com/warstwa.druk/'],
    })
    const pusta = jsonLdOrganizacji(
      { nazwa: 'W', email: 'nie adres', discord: null, instagram: null },
      BAZA,
    )
    expect(pusta).not.toHaveProperty('email')
    expect(pusta).not.toHaveProperty('sameAs')
    expect(
      profileSpolecznosciowe({ discord: 'javascript:alert(1)', instagram: 'http://x.example' }),
    ).toEqual([])
  })

  it('witryna wskazuje organizację jako wydawcę', () => {
    const dane = jsonLdWitryny({ nazwa: 'Warstwa', opis: null, podpis: 'Druk 3D' }, BAZA)
    expect(dane).toMatchObject({
      '@type': 'WebSite',
      name: 'Warstwa',
      description: 'Druk 3D',
      publisher: { '@id': 'https://sklep.example/#organizacja' },
    })
  })

  it('pytania: FAQPage z pełnych par; bez pytań null', () => {
    expect(jsonLdPytan([])).toBeNull()
    const dane = jsonLdPytan([
      { pytanie: 'Ile trwa druk?', odpowiedz: '3–5 dni.' },
      { pytanie: 'Puste?', odpowiedz: ' ' },
    ])
    expect(dane).toEqual({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'Ile trwa druk?',
          acceptedAnswer: { '@type': 'Answer', text: '3–5 dni.' },
        },
      ],
    })
  })

  it('treść z panelu nie zamyka znacznika <script>', () => {
    const json = bezpiecznyJson(jsonLdPytan([{ pytanie: '</script><b>', odpowiedz: 'a & b' }]))
    expect(json).not.toContain('</script>')
    expect(JSON.parse(json).mainEntity[0].name).toBe('</script><b>')
  })
})

describe('altZdjecia', () => {
  const kolory = [kolor('terakota', 'Terakota'), kolor('szalwia', 'Szałwia')]
  it('wpis z panelu ma pierwszeństwo', () => {
    expect(altZdjecia({ alt: 'Wazon na stole', kolorId: 'szalwia' }, 'Wazon', kolory)).toBe(
      'Wazon na stole',
    )
  })
  it('bez wpisu: nazwa z kolorem zdjęcia albo z kolorem domyślnym', () => {
    expect(altZdjecia({ alt: '', kolorId: 'szalwia' }, 'Wazon', kolory)).toBe(
      'Wazon, kolor Szałwia',
    )
    expect(altZdjecia({ alt: ' ', kolorId: null }, 'Wazon', kolory, 'terakota')).toBe(
      'Wazon, kolor Terakota',
    )
  })
  it('nieznany kolor: sama nazwa', () => {
    expect(altZdjecia({ alt: '', kolorId: null }, 'Wazon', kolory)).toBe('Wazon')
    expect(altZdjecia({ alt: '', kolorId: 'inny' }, 'Wazon', kolory)).toBe('Wazon')
  })
})
