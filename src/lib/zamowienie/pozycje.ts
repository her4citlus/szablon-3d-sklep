/**
 * Wycena koszyka na serwerze: każda kwota liczona od nowa z rekordów w bazie
 * (cena wariantu = cena bazowa + dopłata rozmiaru, zapisana w `priceInPLN` przez hook wariantu).
 * Kwoty z koszyka (`subtotal`) ani z żądania nie są używane.
 */
import type { Payload } from 'payload'

import { opcjeWariantu } from '@/lib/sklep/mapowanie'
import { cenaZNapisem, sprawdzNapis, ustawieniaNapisu } from '@/lib/sklep/napis'
import { zapytajSlownikOpcji } from '@/lib/sklep/zapytania'
import type { Cart, Product, Variant } from '@/payload-types'

export const MAKS_ILOSC_POZYCJI = 99
export const MAKS_LICZBA_POZYCJI = 50

export interface PozycjaWyceniona {
  produktId: number
  wariantId: number | null
  nazwa: string
  kolor: string | null
  rozmiar: string | null
  ilosc: number
  /** Cena sztuki razem z dopłatą za napis. */
  cenaJednostkowaGrosze: number
  wartoscGrosze: number
  /** Własny napis klienta (po sprawdzeniu) albo null. */
  napis: string | null
  /** Dopłata za napis za sztukę z produktu (0 bez napisu) — już w `cenaJednostkowaGrosze`. */
  doplataNapisuGrosze: number
}

export class BladKoszyka extends Error {
  /** `status`: 409 — koszyk nieaktualny (produkt zniknął), 400 — błędne dane klienta (np. napis). */
  constructor(
    public readonly komunikat: string,
    public readonly status: 400 | 409 = 409,
  ) {
    super(komunikat)
    this.name = 'BladKoszyka'
  }
}

const idZ = (w: unknown): number | null => {
  if (typeof w === 'number') return w
  if (w && typeof w === 'object' && typeof (w as { id?: unknown }).id === 'number') {
    return (w as { id: number }).id
  }
  return null
}

const PUBLICZNIE = { overrideAccess: false, draft: false, depth: 0, pagination: false } as const

/**
 * Napis pozycji sprawdzony regułami produktu (limit, znaki, wymagany, opcja włączona) i dopłata
 * z produktu — nigdy z danych klienta. Błąd napisu to błąd danych klienta (400).
 */
function napisPozycji(
  pozycja: NonNullable<Cart['items']>[number],
  produkt: Product,
): { napis: string | null; doplataNapisuGrosze: number } {
  const ustawienia = ustawieniaNapisu(produkt.wlasnyNapis)
  const wynik = sprawdzNapis(pozycja.napis, ustawienia)
  if (!wynik.ok) throw new BladKoszyka(`„${produkt.title}”: ${wynik.blad}`, 400)
  return {
    napis: wynik.napis,
    doplataNapisuGrosze: cenaZNapisem(0, ustawienia, wynik.napis),
  }
}

export async function wycenKoszyk(payload: Payload, koszyk: Cart): Promise<PozycjaWyceniona[]> {
  const pozycje = koszyk.items ?? []
  if (pozycje.length === 0) throw new BladKoszyka('Koszyk jest pusty.')
  if (pozycje.length > MAKS_LICZBA_POZYCJI) throw new BladKoszyka('W koszyku jest za dużo pozycji.')

  const idWariantow = pozycje.map((p) => idZ(p.variant)).filter((id): id is number => id != null)

  // Odczyt bez uprawnień administratora: szkice i nieopublikowane produkty są niewidoczne.
  const [warianty, slownik] = await Promise.all([
    idWariantow.length
      ? payload.find({
          collection: 'variants',
          where: { id: { in: idWariantow } },
          limit: 0,
          ...PUBLICZNIE,
        })
      : Promise.resolve({ docs: [] as Variant[] }),
    zapytajSlownikOpcji(payload),
  ])
  const idProduktow = [
    ...pozycje.map((p) => idZ(p.product)),
    ...warianty.docs.map((w) => idZ(w.product)),
  ].filter((id): id is number => id != null)
  const produkty = await payload.find({
    collection: 'products',
    where: { id: { in: idProduktow.length ? [...new Set(idProduktow)] : [-1] } },
    limit: 0,
    ...PUBLICZNIE,
  })
  const mapaWariantow = new Map(warianty.docs.map((w) => [w.id, w]))
  const mapaProduktow = new Map<number, Product>(produkty.docs.map((p) => [p.id, p]))

  return pozycje.map((pozycja) => {
    const ilosc = pozycja.quantity
    if (!Number.isInteger(ilosc) || ilosc < 1 || ilosc > MAKS_ILOSC_POZYCJI) {
      throw new BladKoszyka(`Ilość jednej pozycji musi być od 1 do ${MAKS_ILOSC_POZYCJI}.`)
    }
    const wariantId = idZ(pozycja.variant)
    const wariant = wariantId != null ? mapaWariantow.get(wariantId) : undefined
    if (wariantId != null && !wariant) {
      throw new BladKoszyka('Jeden z produktów w koszyku nie jest już dostępny.')
    }
    const produktId = wariant ? idZ(wariant.product) : idZ(pozycja.product)
    const produkt = produktId != null ? mapaProduktow.get(produktId) : undefined
    if (!produkt || produktId == null) {
      throw new BladKoszyka('Jeden z produktów w koszyku nie jest już dostępny.')
    }
    const zadeklarowanyProdukt = idZ(pozycja.product)
    if (zadeklarowanyProdukt != null && zadeklarowanyProdukt !== produktId) {
      throw new BladKoszyka('Jedna z pozycji w koszyku jest błędna. Usuń ją i dodaj produkt jeszcze raz.')
    }
    if (!wariant && produkt.enableVariants) {
      throw new BladKoszyka(`Wybierz kolor i rozmiar produktu „${produkt.title}”.`)
    }

    const cena = wariant ? wariant.priceInPLN : produkt.priceInPLN
    if (typeof cena !== 'number' || !Number.isInteger(cena) || cena < 0) {
      throw new BladKoszyka(`Produktu „${produkt.title}” nie można teraz kupić, bo nie ma ceny. Usuń go z koszyka albo napisz do nas.`)
    }
    const { kolor, rozmiar } = wariant
      ? opcjeWariantu(wariant, slownik)
      : { kolor: null, rozmiar: null }
    if (kolor?.chwilowoBrak) {
      throw new BladKoszyka(
        `Kolor „${kolor.label}” produktu „${produkt.title}” jest chwilowo niedostępny. Wybierz inny kolor albo usuń tę pozycję z koszyka.`,
      )
    }
    const { napis, doplataNapisuGrosze } = napisPozycji(pozycja, produkt)
    const cenaSztuki = cena + doplataNapisuGrosze
    return {
      produktId,
      wariantId: wariant?.id ?? null,
      nazwa: produkt.title,
      kolor: kolor?.label ?? null,
      rozmiar: rozmiar?.label ?? null,
      ilosc,
      cenaJednostkowaGrosze: cenaSztuki,
      wartoscGrosze: cenaSztuki * ilosc,
      napis,
      doplataNapisuGrosze,
    }
  })
}

/** Koszt dostawy z uwzględnieniem progu darmowej dostawy (próg liczony od wartości produktów). */
export function kosztDostawy(
  kwotaPozycji: number,
  cenaDostawy: number,
  darmowaOdGroszy: number | null | undefined,
): number {
  if (
    typeof darmowaOdGroszy === 'number' &&
    darmowaOdGroszy >= 0 &&
    kwotaPozycji >= darmowaOdGroszy
  ) {
    return 0
  }
  return cenaDostawy
}
