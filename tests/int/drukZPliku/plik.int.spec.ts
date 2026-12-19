// @vitest-environment node
/**
 * „Druk z Twojego pliku”: rozpoznanie modelu po zawartości (nie po nazwie), oczyszczenie nazwy
 * oryginalnej, zapis poza katalogiem publicznym pod losową nazwą, pola tekstowe formularza.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import path from 'path'
import { afterAll, describe, expect, it } from 'vitest'

import { sprawdzPolaZapytania } from '@/lib/drukZPliku/formularz'
import {
  KATALOG_PLIKOW,
  WZOR_NAZWY_NA_DYSKU,
  oczyscNazwe,
  rozpoznajModel,
  sciezkaPliku,
  usunPlik,
  zapiszPlik,
} from '@/lib/drukZPliku/plik'
import { MAKS_PLIK_BAJTY } from '@/lib/drukZPliku/stale'
import { stlBinarny, stlTekstowy, trzyMf } from './pliki'

describe('rozpoznajModel', () => {
  it('przyjmuje binarny STL z długością zgodną z liczbą trójkątów', () => {
    expect(rozpoznajModel(stlBinarny(1), 'kostka.stl')).toEqual({ ok: true, rodzaj: 'stl' })
    expect(rozpoznajModel(stlBinarny(3), 'KOSTKA.STL')).toEqual({ ok: true, rodzaj: 'stl' })
  })

  it('przyjmuje binarny STL, którego nagłówek zaczyna się od „solid”', () => {
    expect(rozpoznajModel(stlBinarny(2, 'solid z programu CAD'), 'a.stl').ok).toBe(true)
  })

  it('odrzuca binarny STL z długością niezgodną z liczbą trójkątów', () => {
    const uciety = stlBinarny(4).subarray(0, 84 + 50 * 3)
    expect(rozpoznajModel(uciety, 'a.stl')).toMatchObject({ ok: false, status: 415 })
    expect(rozpoznajModel(stlBinarny(0), 'a.stl')).toMatchObject({ ok: false, status: 415 })
  })

  it('przyjmuje tekstowy STL („solid … facet … endsolid”)', () => {
    expect(rozpoznajModel(stlTekstowy(), 'a.stl')).toEqual({ ok: true, rodzaj: 'stl' })
  })

  it('odrzuca tekst „solid” bez ścianek i tekst z bajtami zerowymi', () => {
    expect(rozpoznajModel(Buffer.from('solid nic\nendsolid nic\n'), 'a.stl').ok).toBe(false)
    const zZerem = Buffer.concat([stlTekstowy(), Buffer.from([0, 0, 0])])
    expect(rozpoznajModel(zZerem, 'a.stl').ok).toBe(false)
  })

  it('przyjmuje 3MF (ZIP z [Content_Types].xml i końcem archiwum)', () => {
    expect(rozpoznajModel(trzyMf(), 'model.3mf')).toEqual({ ok: true, rodzaj: '3mf' })
  })

  it('odrzuca ZIP bez części 3MF i plik STL nazwany .3mf', () => {
    const zwyklyZip = Buffer.concat([
      Buffer.from('PK\u0003\u0004'),
      Buffer.from('cokolwiek.txt'),
      Buffer.from('PK\u0005\u0006'),
      Buffer.alloc(18),
    ])
    expect(rozpoznajModel(zwyklyZip, 'a.3mf')).toMatchObject({ ok: false, status: 415 })
    expect(rozpoznajModel(stlBinarny(1), 'a.3mf')).toMatchObject({ ok: false, status: 415 })
  })

  it('odrzuca program .exe przemianowany na .stl', () => {
    const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200, 0x90)])
    expect(rozpoznajModel(exe, 'model.stl')).toMatchObject({ ok: false, status: 415 })
  })

  it.each(['model.exe', 'model.stl.exe', 'model', 'model.obj', '.stl', 'model.stl '])(
    'odrzuca rozszerzenie: %s',
    (nazwa) => {
      expect(rozpoznajModel(stlBinarny(1), nazwa)).toMatchObject({ ok: false, status: 415 })
    },
  )

  it('pusty plik: 400, za duży: 413', () => {
    expect(rozpoznajModel(Buffer.alloc(0), 'a.stl')).toMatchObject({ ok: false, status: 400 })
    const duzy = { length: MAKS_PLIK_BAJTY + 1 } as Buffer
    expect(rozpoznajModel(duzy, 'a.stl')).toMatchObject({ ok: false, status: 413 })
  })
})

describe('oczyscNazwe', () => {
  it('zostawia sam tekst nazwy: bez ścieżki, znaków sterujących i nadmiaru', () => {
    expect(oczyscNazwe('C:\\Users\\Perun\\kostka.stl')).toBe('kostka.stl')
    expect(oczyscNazwe('../../etc/passwd.stl')).toBe('passwd.stl')
    expect(oczyscNazwe('zła\u0000nazwa\u202E.stl')).toBe('złanazwa.stl')
    expect(oczyscNazwe('<b>"kostka";.stl')).toBe('bkostka.stl')
    expect(oczyscNazwe('a'.repeat(300) + '.stl').length).toBeLessThanOrEqual(120)
    expect(oczyscNazwe('')).toBe('model')
  })
})

describe('zapis pliku', () => {
  const katalog = mkdtempSync(path.join(tmpdir(), 'druk-z-pliku-'))
  afterAll(() => rmSync(katalog, { recursive: true, force: true }))

  it('domyślny katalog leży poza public/', () => {
    const publiczny = path.resolve(process.cwd(), 'public')
    expect(path.resolve(KATALOG_PLIKOW).startsWith(publiczny)).toBe(false)
    expect(path.resolve(KATALOG_PLIKOW)).toBe(
      path.resolve(process.cwd(), 'dane', 'zapytania-o-druk'),
    )
  })

  it('nazwa na dysku jest losowa, z rozszerzeniem z rozpoznania', async () => {
    const tresc = stlBinarny(1)
    const a = await zapiszPlik(tresc, 'stl', katalog)
    const b = await zapiszPlik(tresc, 'stl', katalog)
    expect(a).not.toBe(b)
    expect(a).toMatch(WZOR_NAZWY_NA_DYSKU)
    expect(readFileSync(path.join(katalog, a)).equals(tresc)).toBe(true)
    await usunPlik(a, katalog)
    expect(existsSync(path.join(katalog, a))).toBe(false)
    await usunPlik(b, katalog)
  })

  it('ścieżka tylko dla nazwy we wzorze (bez wyjścia z katalogu)', () => {
    expect(sciezkaPliku('../sklep.db', katalog)).toBeNull()
    expect(sciezkaPliku('..\\sklep.db', katalog)).toBeNull()
    expect(sciezkaPliku('a.stl', katalog)).toBeNull()
    const nazwa = '0f8fad5b-d9cb-469f-a165-70867728950e.3mf'
    expect(sciezkaPliku(nazwa, katalog)).toBe(path.join(katalog, nazwa))
  })

  it('usunięcie brakującego pliku albo złej nazwy nie rzuca błędu', async () => {
    await expect(usunPlik('0f8fad5b-d9cb-469f-a165-70867728950e.stl', katalog)).resolves.toBe(false)
    await expect(usunPlik('../x', katalog)).resolves.toBe(false)
  })
})

describe('sprawdzPolaZapytania', () => {
  const poprawne = {
    kolor: '5',
    ilosc: '2',
    uwagi: 'Wypełnienie 20%',
    imie: '  Anna  ',
    email: 'Anna@Przyklad.PL',
    zgoda: 'tak',
  }

  it('przyjmuje poprawne pola i je porządkuje', () => {
    expect(sprawdzPolaZapytania(poprawne, ['5'])).toEqual({
      ok: true,
      dane: {
        kolor: '5',
        ilosc: 2,
        uwagi: 'Wypełnienie 20%',
        imie: 'Anna',
        email: 'anna@przyklad.pl',
      },
    })
    expect(sprawdzPolaZapytania({ ...poprawne, kolor: 'dowolny' }, []).ok).toBe(true)
  })

  it.each([
    ['ilosc', { ilosc: '0' }],
    ['ilosc', { ilosc: '51' }],
    ['ilosc', { ilosc: '2.5' }],
    ['ilosc', { ilosc: '1e1' }],
    ['kolor', { kolor: '999' }],
    ['kolor', { kolor: '' }],
    ['uwagi', { uwagi: 'x'.repeat(501) }],
    ['imie', { imie: ' ' }],
    ['email', { email: 'bez-malpy' }],
    ['zgoda', { zgoda: '' }],
  ] as const)('błąd pola %s dla %j', (pole, zmiana) => {
    const wynik = sprawdzPolaZapytania({ ...poprawne, ...zmiana }, ['5'])
    expect(wynik.ok).toBe(false)
    if (!wynik.ok) expect(Object.keys(wynik.bledy)).toEqual([pole])
  })
})
