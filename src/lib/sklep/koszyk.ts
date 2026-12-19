/**
 * Koszyk z wtyczki ecommerce (`useCart().cart`) w prostej postaci dla wyglądu.
 * Czyste funkcje bez importów serwerowych — działają w komponentach klienckich.
 *
 * Wymaga koszyka pobranego z produktem (slug, title, gallery, cena) i wariantem (options, cena),
 * tak jak ustawia to `cartsFetchQuery` w `src/providers/index.tsx`.
 */
import type { Cart, Media, Product, Variant, VariantOption } from '@/payload-types'

import { sciezkaPliku } from './adres'
import { cenaZNapisem, ustawieniaNapisu } from './napis'
import type { IdDokumentu, Zdjecie } from './typy'
import { zdjeciaDlaKoloru } from './wybor'

/** Najwięcej sztuk jednej pozycji, jakie da się ustawić licznikiem w witrynie. */
export const MAKS_SZTUK_POZYCJI = 20

export interface PozycjaKoszyka {
  /** Id pozycji w koszyku — przekazuj do `incrementItem`, `decrementItem`, `removeItem`. */
  id: string
  produktId: IdDokumentu
  slug: string
  nazwa: string
  kolor: { id: string; nazwa: string; hex: string } | null
  rozmiar: { id: string; nazwa: string } | null
  /** Własny napis klienta albo null. Ten sam produkt z innym napisem to osobna pozycja. */
  napis: string | null
  /** Cena sztuki z dopłatą za napis (orientacyjnie — kwotę zamówienia liczy serwer). */
  cenaSztukiGrosze: number
  ilosc: number
  /** Zdjęcie w kolorze pozycji, a gdy takiego nie ma — zdjęcie domyślne produktu. */
  zdjecie: Zdjecie | null
}

type KoszykZWtyczki = Pick<Cart, 'items' | 'purchasedAt'> | null | undefined
type PozycjaZWtyczki = NonNullable<Cart['items']>[number]

const jestDokumentem = <T extends { id: number }>(
  wartosc: T | number | null | undefined,
): wartosc is T => typeof wartosc === 'object' && wartosc !== null

function opcjeWariantu(wariant: Variant | null): VariantOption[] {
  return (wariant?.options ?? []).filter((o): o is VariantOption => jestDokumentem(o))
}

function zdjeciaProduktu(produkt: Product): Zdjecie[] {
  const wynik: Zdjecie[] = []
  for (const pozycja of produkt.gallery ?? []) {
    if (!jestDokumentem<Media>(pozycja.image) || !pozycja.image.url) continue
    const opcja = pozycja.variantOption
    wynik.push({
      url: sciezkaPliku(pozycja.image.url),
      alt: pozycja.image.alt,
      szerokosc: pozycja.image.width ?? null,
      wysokosc: pozycja.image.height ?? null,
      kolorId: jestDokumentem<VariantOption>(opcja) ? opcja.value : null,
    })
  }
  return wynik
}

function pozycjaKoszyka(pozycja: PozycjaZWtyczki): PozycjaKoszyka | null {
  const produkt = pozycja.product
  if (!pozycja.id || !jestDokumentem<Product>(produkt) || !produkt.slug) return null
  const wariant = jestDokumentem<Variant>(pozycja.variant) ? pozycja.variant : null
  const opcje = opcjeWariantu(wariant)
  // Kolor filamentu ma zawsze pole `hex`; pozostała opcja wariantu to rozmiar.
  const kolor = opcje.find((o) => Boolean(o.hex)) ?? null
  const rozmiar = opcje.find((o) => !o.hex) ?? null
  return {
    id: pozycja.id,
    produktId: produkt.id,
    slug: produkt.slug,
    nazwa: produkt.title,
    kolor: kolor ? { id: kolor.value, nazwa: kolor.label, hex: kolor.hex ?? '#000000' } : null,
    rozmiar: rozmiar ? { id: rozmiar.value, nazwa: rozmiar.label } : null,
    napis: pozycja.napis ?? null,
    cenaSztukiGrosze: cenaZNapisem(
      wariant?.priceInPLN ?? produkt.priceInPLN ?? 0,
      ustawieniaNapisu(produkt.wlasnyNapis),
      pozycja.napis,
    ),
    ilosc: pozycja.quantity,
    zdjecie: zdjeciaDlaKoloru(zdjeciaProduktu(produkt), kolor?.value ?? null).zdjecia[0] ?? null,
  }
}

/** Koszyk, z którego powstało już zamówienie (serwer ustawia `purchasedAt`) — nie da się go zamówić drugi raz. */
export function koszykZamowiony(koszyk: KoszykZWtyczki): boolean {
  return Boolean(koszyk?.purchasedAt)
}

/**
 * Pozycje koszyka w kolejności dodania; pozycje bez produktu (usunięty z oferty) są pomijane.
 * Koszyk już zamówiony jest dla witryny pusty — klient zaczyna nowy.
 */
export function pozycjeKoszyka(koszyk: KoszykZWtyczki): PozycjaKoszyka[] {
  if (koszykZamowiony(koszyk)) return []
  return (koszyk?.items ?? []).map(pozycjaKoszyka).filter((p): p is PozycjaKoszyka => p !== null)
}

/**
 * Czy rzeczy z anulowanego zamówienia naprawdę są z powrotem w koszyku tej przeglądarki: wtyczka
 * trzyma właśnie koszyk tego zamówienia, serwer go zwolnił (bez `purchasedAt`) i ma on pozycje.
 * Gość, który w międzyczasie odwiedził sklep, ma już nowy koszyk (stary witryna porzuciła) — wtedy `false`.
 */
export function czyKoszykZamowieniaWrocil(
  koszyk: (KoszykZWtyczki & { id?: number | string }) | null | undefined,
  idKoszykaZamowienia: number | string | null,
): boolean {
  if (!koszyk || idKoszykaZamowienia == null || koszyk.id == null) return false
  return String(koszyk.id) === String(idKoszykaZamowienia) && pozycjeKoszyka(koszyk).length > 0
}

/** Co witryna wie w chwili dodawania do koszyka (patrz `dodawanieCzeka`). */
export interface StanPrzedDodaniem {
  /** `PorzadekKoszyka` zakłada koszyk zastępczy albo wczytuje klienta od nowa. */
  odkladanie: boolean
  /** `useCart().cart` z wtyczki. */
  koszyk: KoszykZWtyczki | null | undefined
  /** Sesja ze strony: `undefined` — jeszcze nie wiadomo, `false` — gość, `true` — klient. */
  zalogowany: boolean | undefined
  /** `useEcommerce().user` — klient wczytany przez wtyczkę razem z listą koszyków. */
  klient: { cart?: { docs?: unknown[] | null } | null } | null | undefined
  /** Czy w pamięci przeglądarki jest identyfikator koszyka, który wtyczka wczytuje przy starcie. */
  koszykWPamieci: boolean
}

/**
 * Czy „Dodaj do koszyka” musi poczekać. Wtyczka dodaje do koszyka, który akurat trzyma, a bez
 * koszyka zakłada nowy. Przy starcie strony wczytuje koszyk z pamięci przeglądarki i z konta
 * klienta i ustawia go po odpowiedzi serwera — także wtedy, gdy w międzyczasie założyła już inny.
 * Produkt dodany przed końcem wczytywania trafiał więc do koszyka, który zaraz potem był
 * podmieniany (albo do koszyka już zamówionego) i znikał.
 */
export function dodawanieCzeka(stan: StanPrzedDodaniem): boolean {
  if (stan.odkladanie || koszykZamowiony(stan.koszyk)) return true
  if (stan.zalogowany === undefined) return true
  if (stan.koszyk) return false
  if (stan.koszykWPamieci) return true
  if (!stan.zalogowany) return false
  // Klient: wtyczka jeszcze nie wczytała konta albo ma na nim koszyk, którego nie wczytała.
  if (!stan.klient) return true
  return (stan.klient.cart?.docs?.length ?? 0) > 0
}

/** Etap wczytywania koszyka na stronie zamówienia. */
export type StanKoszyka = 'wczytywanie' | 'gotowy' | 'brak'

export interface ZrodlaKoszyka {
  /** Czy komponent działa już w przeglądarce (pamięć przeglądarki jest czytelna). */
  zamontowano: boolean
  /** `useCart().cart` z wtyczki. */
  koszyk: unknown
  /** Czy serwer widział sesję klienta przy wyświetleniu strony. */
  zalogowany: boolean
  /** `useEcommerce().user` — klient wczytany przez wtyczkę razem z listą koszyków (`cart.docs`). */
  klient: { cart?: { docs?: unknown[] | null } | null } | null | undefined
  /** Czy w pamięci przeglądarki jest identyfikator koszyka, który wtyczka właśnie wczytuje. */
  koszykWPamieci: boolean
}

/**
 * Czy koszyk jest, nie ma go, czy wtyczka dopiero go wczytuje — z tego, co wtyczka już wie, bez
 * zegara. Wtyczka wczytuje koszyk z pamięci przeglądarki (gość) albo pierwszy z `user.cart.docs`
 * (zalogowany); dopóki któreś z tych źródeł zapowiada koszyk, a go nie ma, trwa wczytywanie.
 */
export function stanKoszyka(zrodla: ZrodlaKoszyka): StanKoszyka {
  if (!zrodla.zamontowano) return 'wczytywanie'
  if (zrodla.koszyk) return 'gotowy'
  if (zrodla.koszykWPamieci) return 'wczytywanie'
  if (!zrodla.zalogowany) return 'brak'
  if (!zrodla.klient) return 'wczytywanie'
  return (zrodla.klient.cart?.docs?.length ?? 0) > 0 ? 'wczytywanie' : 'brak'
}

export function sumaKoszyka(pozycje: PozycjaKoszyka[]): number {
  return pozycje.reduce((suma, p) => suma + p.cenaSztukiGrosze * p.ilosc, 0)
}

export function sztukWKoszyku(pozycje: PozycjaKoszyka[]): number {
  return pozycje.reduce((suma, p) => suma + p.ilosc, 0)
}
