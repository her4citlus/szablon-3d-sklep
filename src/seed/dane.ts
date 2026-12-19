/**
 * Odczyt i podstawowa walidacja pliku dane/sklep.json (dane pokazowe sklepu).
 */
import fs from 'node:fs/promises'
import path from 'node:path'

export interface FilamentJson {
  id: string
  nazwa: string
  hex: string
  material: string
}

export interface RozmiarJson {
  id: string
  nazwa: string
  doplataGrosze: number
}

export interface ProduktJson {
  slug: string
  nazwa: string
  kategoria: string
  cenaGrosze: number
  krotko: string
  opis: string
  material: string
  wymiaryMm: [number, number, number]
  wagaG: number
  czasDrukuH: number
  warstwaMm: number
  kolory: string[]
  rozmiary: RozmiarJson[]
  nowosc: boolean
  /** Własny napis na wydruku (opcjonalnie); brak = klient nie podaje napisu. */
  napis?: NapisJson
}

export interface NapisJson {
  /** Nazwa pola dla klienta; brak = „Twój napis”. */
  etykieta?: string
  limitZnakow: number
  doplataGrosze: number
  wymagany?: boolean
}

export interface DaneSklepu {
  sklep: {
    nazwa: string
    podpis: string
    opis: string
    motyw: 'jasny' | 'nocny'
    akcent: string
    waluta: string
    czasRealizacjiDni: [number, number]
    email: string
    discord: string
    instagram: string
    /** Pola zakładek Sprzedawca i Zwroty — fikcyjne dane przykładowe (lista kontrolna je rozpoznaje). */
    czasOdpowiedzi?: string
    sprzedawca?: { nazwa: string; nip: string; ulica: string; kodPocztowy: string; miasto: string }
    zwroty?: { dniNaOdstapienie: number; kosztOdeslania: 'klient' | 'sprzedawca'; adres: string }
  }
  filamenty: FilamentJson[]
  kategorie: { slug: string; nazwa: string; opis: string }[]
  produkty: ProduktJson[]
  dostawy: {
    id: string
    nazwa: string
    cenaGrosze: number
    czas: string
    miejsce?: string
    wymagaPunktu: boolean
  }[]
  darmowaDostawaOdGroszy: number | null
  pytania: { pytanie: string; odpowiedz: string }[]
}

export const KATALOG_PROJEKTU = process.cwd()
export const PLIK_DANYCH = path.join(KATALOG_PROJEKTU, 'dane', 'sklep.json')
export const KATALOG_ZDJEC = path.join(KATALOG_PROJEKTU, 'assets', 'zdjecia')
export const KATALOG_MODELI = path.join(KATALOG_PROJEKTU, 'assets', 'modele')

function wymagaj(warunek: unknown, komunikat: string): asserts warunek {
  if (!warunek) throw new Error(`dane/sklep.json: ${komunikat}`)
}

function sprawdzNapisJson(p: ProduktJson): void {
  if (p.napis === undefined) return
  const { limitZnakow, doplataGrosze } = p.napis
  wymagaj(
    Number.isInteger(limitZnakow) && limitZnakow >= 1 && limitZnakow <= 40,
    `produkt ${p.slug}: limit znaków napisu od 1 do 40`,
  )
  wymagaj(
    Number.isInteger(doplataGrosze) && doplataGrosze >= 0,
    `produkt ${p.slug}: zła dopłata za napis`,
  )
}

export async function wczytajDane(): Promise<DaneSklepu> {
  const surowe: unknown = JSON.parse(await fs.readFile(PLIK_DANYCH, 'utf8'))
  const dane = surowe as DaneSklepu
  wymagaj(dane && typeof dane === 'object', 'plik nie zawiera obiektu')
  wymagaj(dane.sklep?.nazwa, 'brak sklep.nazwa')
  wymagaj(Array.isArray(dane.filamenty), 'brak listy filamenty')
  wymagaj(Array.isArray(dane.kategorie), 'brak listy kategorie')
  wymagaj(Array.isArray(dane.produkty), 'brak listy produkty')
  wymagaj(Array.isArray(dane.dostawy), 'brak listy dostawy')
  wymagaj(Array.isArray(dane.pytania), 'brak listy pytania')

  const filamenty = new Set(dane.filamenty.map((f) => f.id))
  const kategorie = new Set(dane.kategorie.map((k) => k.slug))
  for (const p of dane.produkty) {
    wymagaj(Number.isInteger(p.cenaGrosze) && p.cenaGrosze > 0, `produkt ${p.slug}: zła cena`)
    wymagaj(kategorie.has(p.kategoria), `produkt ${p.slug}: nieznana kategoria ${p.kategoria}`)
    for (const k of p.kolory) wymagaj(filamenty.has(k), `produkt ${p.slug}: nieznany kolor ${k}`)
    for (const r of p.rozmiary) {
      wymagaj(Number.isInteger(r.doplataGrosze), `produkt ${p.slug}: zła dopłata rozmiaru ${r.id}`)
    }
    sprawdzNapisJson(p)
  }
  return dane
}

/** Rozmiar pliku w bajtach albo null, gdy pliku nie ma. */
export async function rozmiarPliku(sciezka: string): Promise<number | null> {
  try {
    const stat = await fs.stat(sciezka)
    return stat.isFile() ? stat.size : null
  } catch (blad) {
    if ((blad as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw blad
  }
}
