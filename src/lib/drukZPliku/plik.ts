/**
 * Plik modelu z formularza „Druk z Twojego pliku”: rozpoznanie po zawartości, oczyszczenie nazwy
 * i zapis na dysku serwera.
 *
 * - Rozszerzenie z nazwy (`.stl`, `.3mf`) to tylko pierwsze sito; decyduje zawartość: STL binarny
 *   (długość = 84 + 50 × liczba trójkątów), STL tekstowy (`solid … facet … vertex … endsolid`, bez
 *   bajtów zerowych) albo 3MF (ZIP: sygnatura `PK\3\4` na początku, rekord końca archiwum i część
 *   `[Content_Types].xml`). Archiwum nie jest rozpakowywane — serwer niczego z niego nie czyta.
 * - Plik ląduje w `dane/zapytania-o-druk/` (poza `public/`, bez żadnego adresu w witrynie) pod losową
 *   nazwą `<uuid>.<stl|3mf>`. Nazwa od klienta zostaje tylko jako oczyszczony tekst w bazie.
 * - Pobrać go może wyłącznie administrator przez endpoint panelu (`./endpoint.ts`).
 */
import { randomUUID } from 'crypto'
import { mkdir, readdir, readFile, stat, unlink, writeFile } from 'fs/promises'
import path from 'path'

import { MAKS_PLIK_BAJTY, megabajty, type RodzajModelu } from './stale'

export const KATALOG_PLIKOW = path.resolve(process.cwd(), 'dane', 'zapytania-o-druk')
export const WZOR_NAZWY_NA_DYSKU =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(stl|3mf)$/

export type WynikRozpoznania =
  { ok: true; rodzaj: RodzajModelu } | { ok: false; status: 400 | 413 | 415; komunikat: string }

const NAGLOWEK_STL = 80
const ROZMIAR_TROJKATA = 50
const SYGNATURA_ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04])
const KONIEC_ZIP = Buffer.from([0x50, 0x4b, 0x05, 0x06])
/** Rekord końca archiwum ZIP: 22 bajty + komentarz do 64 KB. */
const OGON_ZIP = 22 + 0xffff
const CZESC_3MF = Buffer.from('[Content_Types].xml', 'latin1')
const MAKS_NAZWA = 120

const odmowa = (status: 400 | 413 | 415, komunikat: string): WynikRozpoznania => ({
  ok: false,
  status,
  komunikat,
})

function czyStlBinarny(dane: Buffer): boolean {
  if (dane.length < NAGLOWEK_STL + 4) return false
  const trojkaty = dane.readUInt32LE(NAGLOWEK_STL)
  return trojkaty > 0 && dane.length === NAGLOWEK_STL + 4 + ROZMIAR_TROJKATA * trojkaty
}

function czyStlTekstowy(dane: Buffer): boolean {
  if (dane.includes(0)) return false
  const tekst = dane
    .toString('latin1')
    .replace(/^﻿|^ï»¿/, '')
    .trimStart()
  if (!/^solid\b/i.test(tekst)) return false
  const male = tekst.toLowerCase()
  return male.includes('facet') && male.includes('vertex') && male.includes('endsolid')
}

function czy3mf(dane: Buffer): boolean {
  if (!dane.subarray(0, 4).equals(SYGNATURA_ZIP)) return false
  const ogon = dane.subarray(Math.max(0, dane.length - OGON_ZIP))
  return ogon.includes(KONIEC_ZIP) && dane.includes(CZESC_3MF)
}

/** Rozszerzenie z nazwy pliku od klienta albo `null` (sprawdza całą nazwę, bez przycinania). */
export function rozszerzenieModelu(nazwa: string): RodzajModelu | null {
  const dopasowanie = /\.(stl|3mf)$/i.exec(nazwa)
  return dopasowanie ? (dopasowanie[1]!.toLowerCase() as RodzajModelu) : null
}

/** Czy plik jest modelem STL albo 3MF — po rozszerzeniu, rozmiarze i zawartości. */
export function rozpoznajModel(dane: Buffer, nazwa: string): WynikRozpoznania {
  const rozszerzenie = rozszerzenieModelu(nazwa)
  // Sama kropka z rozszerzeniem („.stl”) to nie nazwa pliku z modelem.
  if (!rozszerzenie || nazwa.length <= rozszerzenie.length + 1) {
    return odmowa(415, 'Przyjmujemy tylko pliki STL i 3MF (rozszerzenie .stl albo .3mf).')
  }
  if (dane.length === 0) return odmowa(400, 'Plik jest pusty.')
  if (dane.length > MAKS_PLIK_BAJTY) {
    return odmowa(413, `Plik jest za duży. Limit to ${megabajty(MAKS_PLIK_BAJTY)}.`)
  }
  if (rozszerzenie === 'stl') {
    return czyStlBinarny(dane) || czyStlTekstowy(dane)
      ? { ok: true, rodzaj: 'stl' }
      : odmowa(
          415,
          'Ten plik nie wygląda na model STL. Wyeksportuj model jeszcze raz i spróbuj ponownie.',
        )
  }
  return czy3mf(dane)
    ? { ok: true, rodzaj: '3mf' }
    : odmowa(
        415,
        'Ten plik nie wygląda na model 3MF. Wyeksportuj model jeszcze raz i spróbuj ponownie.',
      )
}

// Znaki sterujące i znaki kierunku tekstu (np. U+202E odwraca kolejność liter w nazwie).
// Zakres znaków sterujących w wyrażeniu jest celowy: właśnie je usuwamy z nazwy pliku.
const NIEWIDOCZNE = /[\u0000-\u001F\u007F-\u009F​-‏‪-‮⁦-⁩﻿]/g
const SPOZA_LISTY = /[^\p{L}\p{N} ._()+-]/gu

/**
 * Nazwa od klienta jako zwykły tekst do pokazania w panelu: bez ścieżki, znaków niewidocznych
 * i znaków spoza liter, cyfr, spacji i `._()+-`, najwyżej 120 znaków (z zachowaniem rozszerzenia).
 */
export function oczyscNazwe(surowa: string): string {
  const bezSciezki = surowa.split(/[\\/]/).pop() ?? ''
  const czysta = bezSciezki
    .replace(NIEWIDOCZNE, '')
    .replace(SPOZA_LISTY, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+/, '')
    .trim()
  if (!czysta) return 'model'
  if (czysta.length <= MAKS_NAZWA) return czysta
  const rozszerzenie = /\.[a-z0-9]{1,4}$/i.exec(czysta)?.[0] ?? ''
  return czysta.slice(0, MAKS_NAZWA - rozszerzenie.length) + rozszerzenie
}

/** Pełna ścieżka pliku o nazwie z wzoru; inna nazwa (np. z `..`) daje `null`. */
export function sciezkaPliku(nazwa: string, katalog = KATALOG_PLIKOW): string | null {
  return WZOR_NAZWY_NA_DYSKU.test(nazwa) ? path.join(katalog, nazwa) : null
}

/** Zapisuje plik pod nową losową nazwą (tylko do odczytu właściciela procesu) i ją zwraca. */
export async function zapiszPlik(
  dane: Buffer,
  rodzaj: RodzajModelu,
  katalog = KATALOG_PLIKOW,
): Promise<string> {
  await mkdir(katalog, { recursive: true, mode: 0o700 })
  const nazwa = `${randomUUID()}.${rodzaj}`
  // `wx`: nigdy nie nadpisuje istniejącego pliku.
  await writeFile(path.join(katalog, nazwa), dane, { flag: 'wx', mode: 0o600 })
  return nazwa
}

export async function czytajPlik(nazwa: string, katalog = KATALOG_PLIKOW): Promise<Buffer | null> {
  const sciezka = sciezkaPliku(nazwa, katalog)
  if (!sciezka) return null
  try {
    return await readFile(sciezka)
  } catch (blad) {
    if ((blad as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw blad
  }
}

/** Usuwa plik; `false`, gdy nazwa jest spoza wzoru albo pliku już nie ma. Inne błędy rzuca. */
export async function usunPlik(nazwa: string, katalog = KATALOG_PLIKOW): Promise<boolean> {
  const sciezka = sciezkaPliku(nazwa, katalog)
  if (!sciezka) return false
  try {
    await unlink(sciezka)
    return true
  } catch (blad) {
    if ((blad as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw blad
  }
}

/** Pliki w katalogu (tylko nazwy z wzoru) z rozmiarem i czasem zmiany. Brak katalogu = pusta lista. */
export async function plikiWKatalogu(
  katalog = KATALOG_PLIKOW,
): Promise<{ nazwa: string; bajty: number; zmienionoMs: number }[]> {
  let nazwy: string[]
  try {
    nazwy = await readdir(katalog)
  } catch (blad) {
    if ((blad as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw blad
  }
  const pliki = await Promise.all(
    nazwy
      .filter((n) => WZOR_NAZWY_NA_DYSKU.test(n))
      .map(async (nazwa) => {
        try {
          const s = await stat(path.join(katalog, nazwa))
          return { nazwa, bajty: s.size, zmienionoMs: s.mtimeMs }
        } catch (blad) {
          // Plik zniknął między listą a odczytem (porządki, usunięcie zapytania) — pomijamy.
          if ((blad as NodeJS.ErrnoException).code === 'ENOENT') return null
          throw blad
        }
      }),
  )
  return pliki.filter((p) => p !== null)
}

/** Łączny rozmiar plików modeli w katalogu (w bajtach). */
export async function zajeteMiejsce(katalog = KATALOG_PLIKOW): Promise<number> {
  return (await plikiWKatalogu(katalog)).reduce((suma, p) => suma + p.bajty, 0)
}
