// @vitest-environment node
/**
 * Seed nie dokłada kopii zdjęć i modeli przy kolejnym uruchomieniu, a porządki usuwają tylko
 * nieużywane pokazowe pliki. Przyczyna usterki: plik leżał już na dysku, więc Payload zapisywał
 * nowy pod nazwą `-3`, `-7`, a seed szukał tylko dokładnej nazwy i przy następnym uruchomieniu
 * wgrywał kolejną kopię.
 */
import { randomBytes } from 'node:crypto'
import { copyFile, mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { KATALOG_ZDJEC, wczytajDane, type DaneSklepu } from '@/seed/dane'
import {
  type Slowniki,
  wgrajPlik,
  zasilKategorie,
  zasilOpcjeKolorow,
  zasilProdukt,
} from '@/seed/katalog'
import { rdzenPliku } from '@/seed/nazwyPlikow'
import { plikiDoUsuniecia, polaWskazujaNaPliki, porzadki } from '@/seed/porzadki'
import { payloadTestowy } from '../../helpers/zamowienia'

const KATALOG_MEDIOW = path.join(process.cwd(), 'public', 'media')
const ZDJECIE_POKAZOWE = 'brelok-hex-2.webp'

let payload: Payload
let dane: DaneSklepu
let katalogTymczasowy: string

const policz = async () => ({
  media: (await payload.count({ collection: 'media' })).totalDocs,
  modele3d: (await payload.count({ collection: 'modele3d' })).totalDocs,
})

async function seedKatalogu(): Promise<void> {
  const kategorie = await zasilKategorie(payload, dane)
  const { typy, kolory } = await zasilOpcjeKolorow(payload, dane)
  const nazwyKolorow = new Map(dane.filamenty.map((f) => [f.id, f.nazwa]))
  const slowniki: Slowniki = { kategorie, typy, kolory, nazwyKolorow }
  for (const p of dane.produkty) await zasilProdukt(payload, p, slowniki)
}

beforeAll(async () => {
  payload = await payloadTestowy()
  dane = await wczytajDane()
  katalogTymczasowy = await mkdtemp(path.join(os.tmpdir(), 'seed-pliki-'))
})

afterAll(async () => {
  await rm(katalogTymczasowy, { recursive: true, force: true })
})

describe('rdzenPliku', () => {
  it('pomija jedną liczbę na końcu, którą Payload podbija przy kolizji nazw', () => {
    expect(rdzenPliku('wazon-spirala-3.glb')).toBe('wazon-spirala.glb')
    expect(rdzenPliku('wazon-spirala.glb')).toBe('wazon-spirala.glb')
    expect(rdzenPliku('brelok-hex-7.webp')).toBe(rdzenPliku('brelok-hex-2.webp'))
    expect(rdzenPliku('brelok-hex--blekit-4.webp')).toBe('brelok-hex--blekit.webp')
  })

  it('zdjęcie koloru i ujęcie 2 tego samego produktu mają różne rdzenie', () => {
    expect(rdzenPliku('brelok-hex--blekit-1.webp')).not.toBe(rdzenPliku('brelok-hex-2.webp'))
    expect(rdzenPliku('brelok-hex-2.webp')).not.toBe(rdzenPliku('brelok-hex.glb'))
  })
})

describe('Seed — pliki bez duplikatów', () => {
  it('plik leży już na dysku: drugie wgranie nie tworzy kolejnej kopii', async () => {
    const nazwa = `perun-proba-${randomBytes(4).toString('hex')}.webp`
    const zrodlo = path.join(katalogTymczasowy, nazwa)
    const naDysku = path.join(KATALOG_MEDIOW, nazwa)
    await copyFile(path.join(KATALOG_ZDJEC, ZDJECIE_POKAZOWE), zrodlo)
    // Stan z usterki: plik o tej nazwie jest na dysku, ale nie ma go w bazie.
    await copyFile(zrodlo, naDysku)
    const utworzone: number[] = []
    try {
      const pierwszy = await wgrajPlik(payload, 'media', zrodlo, { alt: 'Perun, próba seeda' })
      const drugi = await wgrajPlik(payload, 'media', zrodlo, { alt: 'Perun, próba seeda' })
      if (pierwszy) utworzone.push(pierwszy)
      if (drugi && drugi !== pierwszy) utworzone.push(drugi)
      expect(drugi).toBe(pierwszy)
      const { totalDocs } = await payload.count({
        collection: 'media',
        where: { filename: { like: nazwa.replace('.webp', '') } },
      })
      expect(totalDocs).toBe(1)
    } finally {
      for (const id of utworzone) await payload.delete({ collection: 'media', id })
      await rm(naDysku, { force: true })
    }
  })

  it('plik sprzedawcy z tym samym rdzeniem nazwy i inną treścią zostaje nietknięty', async () => {
    const trzon = `perun-zbieg-${randomBytes(4).toString('hex')}`
    const zrodlo = path.join(katalogTymczasowy, `${trzon}.webp`)
    await copyFile(path.join(KATALOG_ZDJEC, ZDJECIE_POKAZOWE), zrodlo)
    // Sprzedawca wgrał inne zdjęcie, które Payload zapisał pod nazwą z liczbą (`-3`).
    const plikSprzedawcy = path.join(katalogTymczasowy, `${trzon}-3.webp`)
    await copyFile(path.join(KATALOG_ZDJEC, 'brelok-hex-1.webp'), plikSprzedawcy)
    const sprzedawcy = await payload.create({
      collection: 'media',
      data: { alt: 'Zdjęcie sprzedawcy' },
      filePath: plikSprzedawcy,
    })
    const utworzone: number[] = [sprzedawcy.id]
    try {
      const wgrany = await wgrajPlik(payload, 'media', zrodlo, { alt: 'Perun, pokazowe' })
      if (wgrany && wgrany !== sprzedawcy.id) utworzone.push(wgrany)
      expect(wgrany).not.toBe(sprzedawcy.id)
      const poSeedzie = await payload.findByID({ collection: 'media', id: sprzedawcy.id })
      expect(poSeedzie.filename).toBe(sprzedawcy.filename)
      expect(poSeedzie.filesize).toBe(sprzedawcy.filesize)
      expect(poSeedzie.alt).toBe('Zdjęcie sprzedawcy')
    } finally {
      for (const id of utworzone) await payload.delete({ collection: 'media', id })
    }
  })

  it('liczba zdjęć i modeli po pierwszym i drugim seedzie jest taka sama', async () => {
    await seedKatalogu()
    const poPierwszym = await policz()
    await seedKatalogu()
    expect(await policz()).toEqual(poPierwszym)
  }, 240_000)
})

describe('Seed — porządki', () => {
  it('kolekcje z odwołaniami do plików wynikają z konfiguracji, także pola głęboko w grupach', () => {
    const wskazujace = payload.config.collections
      .filter((k) => polaWskazujaNaPliki(k.fields))
      .map((k) => k.slug)
    expect(wskazujace).toContain('products')
    expect(wskazujace).not.toContain('modele3d')
    expect(
      polaWskazujaNaPliki([
        {
          name: 'grupa',
          type: 'group',
          fields: [
            {
              name: 'wiersze',
              type: 'array',
              fields: [{ name: 'model', type: 'upload', relationTo: 'modele3d' }],
            },
          ],
        },
      ]),
    ).toBe(true)
    expect(polaWskazujaNaPliki([{ name: 'opis', type: 'text' }])).toBe(false)
    expect(
      polaWskazujaNaPliki([{ name: 'produkt', type: 'relationship', relationTo: 'products' }]),
    ).toBe(false)
  })

  it('plik użyty tylko w starszej wersji produktu nie trafia na listę', async () => {
    const kopia = await payload.create({
      collection: 'media',
      data: { alt: 'Kopia pokazowa w starszej wersji' },
      filePath: path.join(KATALOG_ZDJEC, ZDJECIE_POKAZOWE),
    })
    const produkt = (
      await payload.find({
        collection: 'products',
        where: { slug: { equals: 'brelok-hex' } },
        depth: 0,
        limit: 1,
      })
    ).docs[0]
    const metaPrzed = produkt.meta?.image ?? null
    try {
      // Wersja wskazuje kopię, a bieżący produkt już nie.
      await payload.update({
        collection: 'products',
        id: produkt.id,
        data: { meta: { ...produkt.meta, image: kopia.id } },
      })
      await payload.update({
        collection: 'products',
        id: produkt.id,
        data: { meta: { ...produkt.meta, image: metaPrzed } },
      })
      const lista = await plikiDoUsuniecia(payload, dane)
      expect(lista.map((p) => p.id)).not.toContain(kopia.id)
    } finally {
      await payload.update({
        collection: 'products',
        id: produkt.id,
        data: { meta: { ...produkt.meta, image: metaPrzed } },
      })
    }
    // Sprzątanie: kopia zostaje w historii wersji, więc test usuwa ją wprost.
    await payload.delete({ collection: 'media', id: kopia.id })
  })

  it('na liście tylko nieużywane kopie pokazowe; plik sprzedawcy i pliki z galerii zostają', async () => {
    const zrodlo = path.join(KATALOG_ZDJEC, ZDJECIE_POKAZOWE)
    // Kopia jak po starszym seedzie: ta sama treść, nazwa z podbitą liczbą, bez odwołań.
    const kopia = await payload.create({
      collection: 'media',
      data: { alt: 'Kopia pokazowa' },
      filePath: zrodlo,
    })
    const wlasnyPlik = path.join(
      katalogTymczasowy,
      `perun-wlasne-${randomBytes(4).toString('hex')}.webp`,
    )
    await copyFile(zrodlo, wlasnyPlik)
    const sprzedawcy = await payload.create({
      collection: 'media',
      data: { alt: 'Zdjęcie sprzedawcy' },
      filePath: wlasnyPlik,
    })
    try {
      expect(kopia.filename).not.toBe(ZDJECIE_POKAZOWE)
      expect(rdzenPliku(kopia.filename!)).toBe(rdzenPliku(ZDJECIE_POKAZOWE))

      const lista = await plikiDoUsuniecia(payload, dane)
      const id = lista.map((p) => p.id)
      expect(id).toContain(kopia.id)
      expect(id).not.toContain(sprzedawcy.id)
      const galeria = await payload.find({
        collection: 'products',
        where: { slug: { equals: 'brelok-hex' } },
        depth: 0,
        limit: 1,
      })
      const wGalerii = (galeria.docs[0]?.gallery ?? []).map((g) =>
        typeof g.image === 'object' ? g.image.id : g.image,
      )
      expect(wGalerii.length).toBeGreaterThan(0)
      for (const zGalerii of wGalerii) expect(id).not.toContain(zGalerii)

      // Podgląd niczego nie zmienia; tryb „usun” kasuje dokładnie listę.
      const przed = await policz()
      await porzadki(payload, dane, false)
      expect(await policz()).toEqual(przed)
      await porzadki(payload, dane, true)
      expect((await policz()).media).toBe(
        przed.media - lista.filter((p) => p.collection === 'media').length,
      )
      expect(
        await payload.count({ collection: 'media', where: { id: { equals: kopia.id } } }),
      ).toMatchObject({
        totalDocs: 0,
      })
      expect(await plikiDoUsuniecia(payload, dane)).toEqual([])
    } finally {
      await payload.delete({ collection: 'media', id: sprzedawcy.id })
      const zostala = await payload.count({
        collection: 'media',
        where: { id: { equals: kopia.id } },
      })
      if (zostala.totalDocs > 0) await payload.delete({ collection: 'media', id: kopia.id })
    }
  })
})
