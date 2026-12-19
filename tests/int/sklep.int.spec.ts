// @vitest-environment node
/**
 * Test warstwy danych witryny (src/lib/sklep) na bazie zasilonej `pnpm seed`.
 * Sprawdza zapytania bez cache (cache Next.js nie działa poza serwerem Next).
 */
import { existsSync } from 'node:fs'
import path from 'node:path'
import { getPayload, type Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import config from '@/payload.config'
import { KATALOG_ZDJEC, wczytajDane } from '@/seed/dane'
import { plikZdjeciaKoloru } from '@/seed/katalog'
import { sciezkaPliku } from '@/lib/sklep/adres'
import { akcentWMotywie, kluczAkcentu } from '@/lib/sklep/akcent'
import { adresKatalogu, filtryZParametrow, saFiltry } from '@/lib/sklep/filtry'
import { bezpiecznyJson, jsonLdProduktu } from '@/lib/sklep/jsonld'
import { pozycjeKoszyka, sumaKoszyka, sztukWKoszyku } from '@/lib/sklep/koszyk'
import {
  bezpiecznyPowrot,
  DOMYSLNY_POWROT,
  parametrPowrotu,
  powrotZParametrow,
} from '@/lib/sklep/powrot'
import {
  bezSierotek,
  formatujCzasDruku,
  formatujLiczbe,
  formatujWage,
  formatujWarstwe,
  formatujWymiary,
  liniaDanych,
  odmiana,
} from '@/lib/sklep/tekst'
import type { Zdjecie } from '@/lib/sklep/typy'
import { cenaWyboru, najjasniejszyKolor, zdjeciaDlaKoloru, znajdzWariant } from '@/lib/sklep/wybor'
import { formatujCene } from '@/lib/sklep/waluta'
import {
  zapytajDostawy,
  zapytajKategorie,
  zapytajProdukt,
  zapytajProdukty,
  zapytajPytania,
  zapytajUstawienia,
} from '@/lib/sklep/zapytania'

let payload: Payload

describe('formatujCene', () => {
  it('formatuje grosze po polsku ze spacjami niełamiącymi', () => {
    expect(formatujCene(3900)).toBe('39,00 zł')
    expect(formatujCene(11900)).toBe('119,00 zł')
    expect(formatujCene(125000)).toBe('1 250,00 zł')
    expect(formatujCene(0)).toBe('0,00 zł')
  })

  it('odrzuca wartości, które nie są liczbą', () => {
    expect(() => formatujCene(Number.NaN)).toThrow(TypeError)
  })
})

describe('warstwa danych sklepu', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
  })

  it('pobierzProdukt("wazon-spirala") zwraca 5 kolorów z hex, 2 rozmiary i ceny wariantów', async () => {
    const produkt = await zapytajProdukt(payload, 'wazon-spirala')
    expect(produkt).not.toBeNull()
    if (!produkt) return

    expect(produkt.kolory).toHaveLength(5)
    for (const kolor of produkt.kolory) expect(kolor.hex).toMatch(/^#[0-9A-F]{6}$/i)
    expect(produkt.kolory[0]).toEqual({
      id: 'terakota',
      nazwa: 'Terakota',
      hex: '#D9653B',
      material: 'PLA mat',
      dostepny: true,
    })

    expect(produkt.rozmiary.map((r) => r.nazwa)).toEqual(['18 cm', '24 cm'])
    expect(produkt.warianty).toHaveLength(10)

    const duzy = produkt.rozmiary.find((r) => r.nazwa === '24 cm')
    const wariantyDuze = produkt.warianty.filter((w) => w.rozmiarId === duzy?.id)
    expect(wariantyDuze).toHaveLength(5)
    for (const w of wariantyDuze) expect(w.cenaGrosze).toBe(11900)

    expect(produkt.cenaBazowaGrosze).toBe(8900)
    expect(produkt.cenaOdGroszy).toBe(8900)
    expect(produkt.maRozneCeny).toBe(true)
    expect(produkt.opis.length).toBeGreaterThan(0)
    expect(produkt.kategoria).toEqual({ slug: 'do-domu', nazwa: 'Do domu' })
    expect(produkt.model3d?.url).toMatch(/\.glb$/)
  })

  it('pobierzProdukt zwraca null dla nieznanego sluga', async () => {
    expect(await zapytajProdukt(payload, 'nie-ma-takiego')).toBeNull()
  })

  it('pobierzProdukty filtruje po kategorii, materiale i frazie oraz sortuje', async () => {
    expect(await zapytajProdukty(payload)).toHaveLength(8)
    expect(await zapytajProdukty(payload, { kategoria: 'na-biurko' })).toHaveLength(3)
    expect(await zapytajProdukty(payload, { kategoria: 'nie-ma' })).toHaveLength(0)

    const petg = await zapytajProdukty(payload, { material: 'PETG' })
    expect(petg.map((p) => p.slug)).toEqual(['stojak-sluchawki'])

    const szukane = await zapytajProdukty(payload, { szukaj: 'wazon' })
    expect(szukane.map((p) => p.slug)).toContain('wazon-spirala')

    // „hex” jest tylko w slugu („Brelok Heks”, brelok-hex); fraza z odstępem pasuje do sluga z myślnikiem.
    const poSlugu = await zapytajProdukty(payload, { szukaj: 'hex' })
    expect(poSlugu.map((p) => p.slug)).toContain('brelok-hex')
    const zOdstepem = await zapytajProdukty(payload, { szukaj: 'brelok hex' })
    expect(zOdstepem.map((p) => p.slug)).toEqual(['brelok-hex'])

    const tanie = await zapytajProdukty(payload, { sortuj: 'cena-rosnaco' })
    expect(tanie[0]?.slug).toBe('brelok-hex')
  })

  it('pobierzUstawienia, pobierzKategorie, pobierzDostawy, pobierzPytania zwracają dane pokazowe', async () => {
    const ustawienia = await zapytajUstawienia(payload)
    expect(ustawienia.nazwa).toBe('Warstwa')
    expect(ustawienia.akcent).toBe('#FF5B24')
    expect(ustawienia.czasRealizacji).toEqual({ odDni: 3, doDni: 5 })

    expect((await zapytajKategorie(payload)).map((k) => k.slug)).toEqual([
      'na-biurko',
      'do-domu',
      'drobiazgi',
    ])

    const dostawy = await zapytajDostawy(payload)
    expect(dostawy.metody).toHaveLength(3)
    expect(dostawy.darmowaOdGroszy).toBe(25000)
    expect(dostawy.metody[0]).toMatchObject({
      id: 'paczkomat',
      cenaGrosze: 1699,
      wymagaPunktu: true,
    })

    expect(await zapytajPytania(payload)).toHaveLength(5)
  })

  it('każdy kolor każdego produktu ma własne zdjęcie z kolorId, a pliki zdjęć istnieją', async () => {
    const dane = await wczytajDane()
    const plikWgrany = (url: string) =>
      path.join(process.cwd(), 'public', 'media', decodeURIComponent(url.split('/').pop() ?? ''))
    const skroty = new Map((await zapytajProdukty(payload)).map((s) => [s.slug, s]))

    for (const p of dane.produkty) {
      const produkt = await zapytajProdukt(payload, p.slug)
      expect(produkt, p.slug).not.toBeNull()
      if (!produkt) continue

      // galeria: kolory w kolejności z dane/sklep.json, potem ujęcie 2 bez koloru
      expect(
        produkt.zdjecia.map((z) => z.kolorId),
        p.slug,
      ).toEqual([...p.kolory, null])
      for (const kolor of p.kolory) {
        expect(existsSync(path.join(KATALOG_ZDJEC, plikZdjeciaKoloru(p.slug, kolor))), kolor).toBe(
          true,
        )
      }
      for (const z of produkt.zdjecia) {
        expect(existsSync(plikWgrany(z.url)), z.url).toBe(true)
        expect([z.szerokosc, z.wysokosc]).toEqual([1000, 1000])
      }
      // jedno zdjęcie na kolor, bez dubli między kolorami
      expect(new Set(produkt.zdjecia.map((z) => z.url)).size).toBe(produkt.zdjecia.length)

      // lista katalogu niesie te same zdjęcia z kolorId
      expect(skroty.get(p.slug)?.zdjecia.map((z) => z.kolorId)).toEqual([...p.kolory, null])
    }
  })
})

describe('funkcje wyglądu (bez bazy)', () => {
  const NBSP = String.fromCharCode(160)
  const zdjecie = (url: string, kolorId: string | null): Zdjecie => ({
    url,
    alt: 'Wazon',
    szerokosc: 1000,
    wysokosc: 1000,
    kolorId,
  })

  it('kluczAkcentu zamienia heks z ustawień na klucz CSS, a nieznany na domyślny', () => {
    expect(kluczAkcentu('#FF5B24')).toBe('pomarancz')
    expect(kluczAkcentu('#2f5bff')).toBe('kobalt')
    expect(kluczAkcentu('#123456')).toBe('pomarancz')
    expect(kluczAkcentu(null)).toBe('pomarancz')
  })

  it('akcentWMotywie: pomarańcz w motywie nocnym staje się żółty, jak w tokenach witryny', () => {
    expect(akcentWMotywie('#FF5B24', 'jasny')).toBe('#FF5B24')
    expect(akcentWMotywie('#ff5b24', 'nocny')).toBe('#FFC421')
    expect(akcentWMotywie('#2F5BFF', 'nocny')).toBe('#2F5BFF')
    expect(akcentWMotywie('#123456', 'nocny')).toBe('#123456')
  })

  it('zdjeciaDlaKoloru wybiera zdjęcia koloru, a bez nich zdjęcia domyślne', () => {
    const galeria = [
      zdjecie('/a-1.webp', null),
      zdjecie('/a-2.webp', null),
      zdjecie('/a--szalwia-1.webp', 'szalwia'),
    ]
    expect(zdjeciaDlaKoloru(galeria, 'szalwia')).toEqual({
      zdjecia: [galeria[2]],
      wKolorze: true,
    })
    expect(zdjeciaDlaKoloru(galeria, 'grafit')).toEqual({
      zdjecia: [galeria[0], galeria[1]],
      wKolorze: false,
    })
    expect(zdjeciaDlaKoloru([galeria[2]], 'grafit').zdjecia).toEqual([galeria[2]])
    expect(zdjeciaDlaKoloru([], 'grafit').zdjecia).toEqual([])
  })

  it('zdjeciaDlaKoloru dokłada zdjęcia bez koloru do galerii koloru domyślnego', () => {
    const galeria = [
      zdjecie('/a--terakota-1.webp', 'terakota'),
      zdjecie('/a--szalwia-1.webp', 'szalwia'),
      zdjecie('/a-2.webp', null),
    ]
    expect(zdjeciaDlaKoloru(galeria, 'terakota', 'terakota')).toEqual({
      zdjecia: [galeria[0], galeria[2]],
      wKolorze: true,
    })
    expect(zdjeciaDlaKoloru(galeria, 'szalwia', 'terakota')).toEqual({
      zdjecia: [galeria[1]],
      wKolorze: true,
    })
    // kolor bez własnego zdjęcia: galeria koloru domyślnego, z informacją, że to inny kolor
    expect(zdjeciaDlaKoloru(galeria, 'grafit', 'terakota')).toEqual({
      zdjecia: [galeria[0], galeria[2]],
      wKolorze: false,
    })
  })

  it('najjasniejszyKolor wybiera kolor o największej jasności', () => {
    const kolory = [
      { id: 'terakota', hex: '#D9683A' },
      { id: 'kreda', hex: '#ECE9E1' },
      { id: 'grafit', hex: '#2B2D33' },
    ]
    expect(najjasniejszyKolor(kolory)?.id).toBe('kreda')
    expect(najjasniejszyKolor([])).toBeNull()
  })

  it('sciezkaPliku zamienia adres własnego API na ścieżkę, a obce adresy zostawia', () => {
    expect(sciezkaPliku('/api/media/file/a.webp')).toBe('/api/media/file/a.webp')
    expect(sciezkaPliku('http://localhost:3210/api/media/file/a.webp')).toBe(
      '/api/media/file/a.webp',
    )
    expect(sciezkaPliku('https://sklep.example/api/modele3d/file/a.glb?v=2')).toBe(
      '/api/modele3d/file/a.glb?v=2',
    )
    expect(sciezkaPliku('https://pliki.example/zdjecia/a.webp')).toBe(
      'https://pliki.example/zdjecia/a.webp',
    )
    expect(sciezkaPliku('to nie jest adres')).toBe('to nie jest adres')
  })

  it('znajdzWariant i cenaWyboru dobierają wariant po kolorze i rozmiarze', () => {
    const warianty = [
      { id: 1, nazwa: 'A', kolorId: 'kreda', rozmiarId: 'm', cenaGrosze: 8900 },
      { id: 2, nazwa: 'B', kolorId: 'kreda', rozmiarId: 'l', cenaGrosze: 11900 },
    ]
    expect(znajdzWariant(warianty, 'kreda', 'l')?.id).toBe(2)
    expect(znajdzWariant(warianty, 'grafit', 'l')).toBeNull()
    expect(cenaWyboru({ warianty, cenaBazowaGrosze: 8900 }, 'kreda', 'l')).toBe(11900)
    expect(cenaWyboru({ warianty: [], cenaBazowaGrosze: 1500 }, null, null)).toBe(1500)
  })

  it('filtry katalogu: odczyt z adresu odrzuca nieznane sortowanie, adres pomija puste pola', () => {
    expect(
      filtryZParametrow({ kategoria: 'na-biurko', sortuj: 'losowo', szukaj: '  wazon ' }),
    ).toEqual({ kategoria: 'na-biurko', material: undefined, sortuj: undefined, szukaj: 'wazon' })
    expect(filtryZParametrow({ sortuj: ['nazwa', 'x'] }).sortuj).toBe('nazwa')
    expect(filtryZParametrow({ szukaj: 'a'.repeat(200) }).szukaj).toHaveLength(80)
    expect(adresKatalogu({})).toBe('/sklep')
    expect(adresKatalogu({ kategoria: 'do-domu', material: 'PLA mat', sortuj: 'domyslnie' })).toBe(
      '/sklep?kategoria=do-domu&material=PLA+mat',
    )
    expect(saFiltry({ sortuj: 'nazwa' })).toBe(false)
    expect(saFiltry({ szukaj: 'wazon' })).toBe(true)
  })

  it('tekst: sierotki, odmiana, linia danych i czas druku', () => {
    expect(bezSierotek('Rzeczy na biurko i do domu')).toBe(
      ['Rzeczy na', 'biurko i', 'do', 'domu'].join(NBSP),
    )
    expect([1, 2, 5, 12, 22].map((n) => odmiana(n, 'rzecz', 'rzeczy', 'rzeczy'))).toEqual([
      'rzecz',
      'rzeczy',
      'rzeczy',
      'rzeczy',
      'rzeczy',
    ])
    expect(odmiana(5, 'produkt', 'produkty', 'produktów')).toBe('produktów')
    expect(
      liniaDanych({
        material: 'PLA mat',
        wymiaryMm: { szerokosc: 90, glebokosc: 90, wysokosc: 180 },
      }),
    ).toBe(`PLA mat · 180${NBSP}mm`)
    expect(
      liniaDanych({
        material: null,
        wymiaryMm: { szerokosc: null, glebokosc: null, wysokosc: null },
      }),
    ).toBe('')
    expect(formatujCzasDruku(0.75)).toBe('45 min')
    expect(formatujCzasDruku(6)).toBe('6 godz.')
  })

  it('wymiary i wagi z przecinkiem dziesiętnym, także na kaflu', () => {
    expect(formatujLiczbe(44.7)).toBe('44,7')
    expect(
      liniaDanych({ material: null, wymiaryMm: { szerokosc: 39, glebokosc: 44.7, wysokosc: 4.8 } }),
    ).toBe(`44,7${NBSP}mm`)
    expect(formatujWymiary({ szerokosc: 39, glebokosc: 44.7, wysokosc: 4.8 })).toBe(
      `39 × 44,7 × 4,8${NBSP}mm`,
    )
    expect(formatujWymiary({ szerokosc: 120, glebokosc: null, wysokosc: 80.5 })).toBe(
      `120 × 80,5${NBSP}mm`,
    )
    expect(formatujWymiary({ szerokosc: null, glebokosc: null, wysokosc: null })).toBeNull()
    expect(formatujWage(12.5)).toBe(`12,5${NBSP}g`)
    expect(formatujWarstwe(0.16)).toBe(`0,16${NBSP}mm`)
  })

  it('bezpiecznyJson nie pozwala zamknąć znacznika script', () => {
    const tekst = bezpiecznyJson({ nazwa: '</script><script>alert(1)</script> & co' })
    expect(tekst).not.toMatch(/[<>&]/)
    expect(JSON.parse(tekst)).toEqual({ nazwa: '</script><script>alert(1)</script> & co' })
  })

  it('pozycjeKoszyka czyta kolor, rozmiar, cenę wariantu i zdjęcie w kolorze', () => {
    const opcja = (id: number, label: string, value: string, hex: string | null) => ({
      id,
      label,
      value,
      hex,
      variantType: 1,
      updatedAt: '',
      createdAt: '',
    })
    const szalwia = opcja(11, 'Szałwia', 'szalwia', '#8FAE8B')
    const media = (id: number, url: string) => ({
      id,
      url,
      alt: 'Wazon',
      updatedAt: '',
      createdAt: '',
    })
    const koszyk = {
      items: [
        {
          id: 'poz-1',
          quantity: 2,
          product: {
            id: 1,
            slug: 'wazon-spirala',
            title: 'Wazon Spirala',
            priceInPLN: 8900,
            gallery: [
              { image: media(1, '/wazon-1.webp') },
              { image: media(2, '/wazon--szalwia-1.webp'), variantOption: szalwia },
            ],
          },
          variant: {
            id: 7,
            priceInPLN: 11900,
            options: [szalwia, opcja(12, '24 cm', 'wazon-spirala-l', null)],
          },
        },
        { id: 'poz-2', quantity: 1, product: 99 },
      ],
    } as unknown as Parameters<typeof pozycjeKoszyka>[0]

    const pozycje = pozycjeKoszyka(koszyk)
    expect(pozycje).toHaveLength(1)
    expect(pozycje[0]).toMatchObject({
      id: 'poz-1',
      slug: 'wazon-spirala',
      nazwa: 'Wazon Spirala',
      kolor: { id: 'szalwia', nazwa: 'Szałwia', hex: '#8FAE8B' },
      rozmiar: { id: 'wazon-spirala-l', nazwa: '24 cm' },
      cenaSztukiGrosze: 11900,
      ilosc: 2,
    })
    expect(pozycje[0].zdjecie?.url).toBe('/wazon--szalwia-1.webp')
    expect(sumaKoszyka(pozycje)).toBe(23800)
    expect(sztukWKoszyku(pozycje)).toBe(2)
    expect(pozycjeKoszyka(null)).toEqual([])
  })
})

describe('dane strukturalne produktu', () => {
  it('jsonLdProduktu podaje zakres cen wariantów i pełne adresy', async () => {
    const produkt = await zapytajProdukt(
      await getPayload({ config: await config }),
      'wazon-spirala',
    )
    expect(produkt).not.toBeNull()
    if (!produkt) return
    const dane = jsonLdProduktu(produkt, { nazwa: 'Warstwa' }, 'https://sklep.example/')
    expect(dane).toMatchObject({
      '@type': 'Product',
      name: 'Wazon Spirala',
      url: 'https://sklep.example/produkt/wazon-spirala',
      offers: { priceCurrency: 'PLN', lowPrice: '89.00', highPrice: '119.00', offerCount: 10 },
    })
    expect((dane.image as string[])[0]).toMatch(/^https:\/\/sklep\.example\/api\/media\/file\//)

    // Zdjęcie z zewnętrznego magazynu ma już pełny adres — nie doklejamy do niego adresu sklepu.
    const zZewnatrz = jsonLdProduktu(
      { ...produkt, zdjecia: [{ ...produkt.zdjecia[0]!, url: 'https://cdn.example/x.webp' }] },
      { nazwa: 'Warstwa' },
      'https://sklep.example/',
    )
    expect(zZewnatrz.image).toEqual(['https://cdn.example/x.webp'])
  })
})

describe('powrót po zalogowaniu', () => {
  it('przepuszcza ścieżki w sklepie razem z parametrami', () => {
    expect(bezpiecznyPowrot('/konto/adresy')).toBe('/konto/adresy')
    expect(bezpiecznyPowrot('/produkt/wazon-spirala?kolor=szalwia#opis')).toBe(
      '/produkt/wazon-spirala?kolor=szalwia#opis',
    )
    expect(bezpiecznyPowrot(['/checkout', '/konto'])).toBe('/checkout')
  })

  it('odrzuca adresy prowadzące poza sklep', () => {
    for (const zly of [
      'https://zly.example/konto',
      '//zly.example',
      '/\\zly.example',
      '/\t/zly.example',
      '/\n/zly.example',
      'javascript:alert(1)',
      'konto',
      ' //zly.example',
      '',
      undefined,
      null,
      '/' + 'a'.repeat(600),
    ]) {
      expect(bezpiecznyPowrot(zly)).toBe(DOMYSLNY_POWROT)
    }
    expect(bezpiecznyPowrot('//zly.example', '/sklep')).toBe('/sklep')
  })

  it('nie wraca na wylogowanie', () => {
    expect(bezpiecznyPowrot('/wyloguj')).toBe(DOMYSLNY_POWROT)
    expect(bezpiecznyPowrot('/logout')).toBe(DOMYSLNY_POWROT)
  })

  it('czyta najpierw powrot, potem stary redirect', () => {
    expect(powrotZParametrow({ powrot: '/konto/zamowienia', redirect: '/checkout' })).toBe(
      '/konto/zamowienia',
    )
    expect(powrotZParametrow({ redirect: '/checkout' })).toBe('/checkout')
    expect(powrotZParametrow({ redirect: 'https://zly.example' })).toBe(DOMYSLNY_POWROT)
    expect(powrotZParametrow({ powrot: '//zly.example', redirect: '/checkout' })).toBe(
      DOMYSLNY_POWROT,
    )
    expect(powrotZParametrow({})).toBe(DOMYSLNY_POWROT)
  })

  it('parametrPowrotu pomija domyślny adres i koduje resztę', () => {
    expect(parametrPowrotu(DOMYSLNY_POWROT)).toBe('')
    expect(parametrPowrotu('/konto/zamowienia/7')).toBe('?powrot=%2Fkonto%2Fzamowienia%2F7')
  })
})
