/**
 * Kod na darmową dostawę w formularzu zamówienia: podgląd kosztu dostawy i dane do wysłania.
 * Czyste funkcje — kwoty to tylko podgląd, zamówienie wycenia serwer (te same zasady: próg
 * darmowej dostawy przed kodem, kod tylko dla objętych nim dostaw).
 */
import type { Dostawa } from '@/lib/sklep/typy'
import { kosztDostawy } from '@/lib/sklep/zamowienie'

import type { StanKoduRabatowego } from './KodRabatowy'

export interface DostawaPodsumowania {
  nazwa: string
  cenaGrosze: number
  /** Kod, który wyzerował koszt dostawy (dopisek „kod XYZ” w podsumowaniu). */
  kod?: string | null
}

const WZOR_SEKRETU = /^[a-f0-9]{40}$/

/** Koszyk do sprawdzenia kodu: id i sekret gościa (tylko poprawny); `null`, gdy koszyka jeszcze nie ma. */
export function koszykDoSprawdzenia(
  id: number | string | undefined,
  sekret: string | null,
): { id: number | string; sekret?: string } | null {
  if (id == null) return null
  return sekret && WZOR_SEKRETU.test(sekret) ? { id, sekret } : { id }
}

/** Kod, który działa: zapis sklepu i klucze objętych dostaw (`null` — każda dostawa). */
export interface KodWWycenie {
  kod: string
  dostawy: readonly string[] | null
}

export interface WarunkiCenyDostawy {
  kwotaPozycjiGrosze: number
  darmowaOdGroszy: number | null | undefined
  kod: KodWWycenie | null
}

/** Dlaczego płatna dostawa kosztuje 0 zł: próg darmowej dostawy albo kod. */
export type PowodBezplatnejDostawy = 'prog' | 'kod'

export interface CenaOpcjiDostawy {
  cenaGrosze: number
  /** Cena przed wyzerowaniem (do przekreślenia) albo `null`, gdy nic nie zmieniło ceny. */
  cenaPrzedGrosze: number | null
  powod: PowodBezplatnejDostawy | null
}

/** Metoda dostawy ze strony zamówienia; `id` to stały klucz dostawy (np. „paczkomat”). */
type MetodaDostawy = Pick<Dostawa, 'id' | 'nazwa' | 'cenaGrosze'>

const kodObejmuje = (kod: KodWWycenie | null, klucz: string): kod is KodWWycenie =>
  kod !== null && (kod.dostawy === null || kod.dostawy.includes(klucz))

/**
 * Cena jednej opcji dostawy — ta sama dla listy opcji i dla podsumowania. Próg darmowej dostawy
 * ma pierwszeństwo przed kodem (serwer wtedy kodu nie zużywa); dostawa bezpłatna z natury nie ma
 * czego przekreślać.
 */
export function cenaOpcjiDostawy(
  metoda: Pick<MetodaDostawy, 'id' | 'cenaGrosze'>,
  warunki: WarunkiCenyDostawy,
): CenaOpcjiDostawy {
  const cena = metoda.cenaGrosze
  if (cena <= 0) return { cenaGrosze: 0, cenaPrzedGrosze: null, powod: null }
  if (kosztDostawy(warunki.kwotaPozycjiGrosze, cena, warunki.darmowaOdGroszy) === 0) {
    return { cenaGrosze: 0, cenaPrzedGrosze: cena, powod: 'prog' }
  }
  if (kodObejmuje(warunki.kod, metoda.id)) {
    return { cenaGrosze: 0, cenaPrzedGrosze: cena, powod: 'kod' }
  }
  return { cenaGrosze: cena, cenaPrzedGrosze: null, powod: null }
}

/** Wybrana dostawa w podsumowaniu; dopisek „kod XYZ” tylko, gdy to kod wyzerował jej koszt. */
export function dostawaDoPodsumowania(
  metoda: MetodaDostawy | null,
  warunki: WarunkiCenyDostawy,
): DostawaPodsumowania | null {
  if (!metoda) return null
  const cena = cenaOpcjiDostawy(metoda, warunki)
  return {
    nazwa: metoda.nazwa,
    cenaGrosze: cena.cenaGrosze,
    kod: cena.powod === 'kod' && warunki.kod ? warunki.kod.kod : null,
  }
}

/** Pole `kodRabatowy` danych zamówienia — tylko kod, który działa. */
export function kodDoDanych(stan: Pick<StanKoduRabatowego, 'zastosowany'>): {
  kodRabatowy?: string
} {
  return stan.zastosowany ? { kodRabatowy: stan.zastosowany } : {}
}

/**
 * Suma z podsumowania do porównania przez serwer (`kwotaPokazana`). Bez wybranej dostawy podsumowanie
 * nie pokazuje sumy z dostawą — wtedy nie wysyłamy nic (serwer i tak odrzuci brak dostawy).
 */
export function kwotaDoPorownania(
  kwotaPozycjiGrosze: number,
  dostawa: Pick<DostawaPodsumowania, 'cenaGrosze'> | null,
): { kwotaPokazana?: number } {
  return dostawa ? { kwotaPokazana: kwotaPozycjiGrosze + dostawa.cenaGrosze } : {}
}
