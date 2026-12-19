/**
 * Dane strukturalne (schema.org): produkt, okruszki, organizacja, witryna, pytania; oraz
 * bezpieczne wstawianie JSON do znacznika <script>. Każdy blok to osobna funkcja.
 */
import { adresKatalogu } from './filtry'
import { adresPoczty } from './sprzedawca'
import type { Produkt, Pytanie, Ustawienia } from './typy'

/**
 * JSON gotowy do wstawienia w `<script type="application/ld+json">`. Znaki, którymi dałoby się
 * zamknąć znacznik albo zacząć komentarz HTML (`<`, `>`, `&`) oraz separatory wiersza U+2028/U+2029
 * są zapisane jako sekwencje \uXXXX, więc treść z panelu nie wyjdzie poza skrypt.
 */
// Znaki U+2028 i U+2029 budowane z kodu, bo wpisane wprost w wyrażenie regularne kończą wiersz.
const SEPARATOR_WIERSZA = new RegExp(String.fromCharCode(0x2028), 'g')
const SEPARATOR_AKAPITU = new RegExp(String.fromCharCode(0x2029), 'g')

export function bezpiecznyJson(dane: unknown): string {
  return JSON.stringify(dane)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(SEPARATOR_WIERSZA, '\\u2028')
    .replace(SEPARATOR_AKAPITU, '\\u2029')
}

const naZlote = (grosze: number): string => (grosze / 100).toFixed(2)

const bezUkosnika = (adres: string): string => adres.replace(/\/+$/, '')

/**
 * Dostępność ze słownika schema.org obsługiwanego przez Google. MadeToOrder go nie ma, a druk
 * na zamówienie można kupić od ręki, więc to InStock; OutOfStock tylko przy „chwilowo brak”.
 */
const W_SPRZEDAZY = 'https://schema.org/InStock'
const BRAK = 'https://schema.org/OutOfStock'
const NOWY = 'https://schema.org/NewCondition'

/** Produkt jest niedostępny, gdy ma kolory i wszystkie są oznaczone „chwilowo brak”. */
function czyWszystkoNiedostepne(produkt: Pick<Produkt, 'kolory'>): boolean {
  return produkt.kolory.length > 0 && produkt.kolory.every((k) => !k.dostepny)
}

/** Oferty pojedynczych wariantów: cena, dostępność koloru i adres z wyborem w parametrach. */
function ofertyWariantow(
  produkt: Produkt,
  adres: string,
  sprzedawca: Record<string, unknown>,
): Record<string, unknown>[] {
  const dostepnoscKoloru = new Map(produkt.kolory.map((k) => [k.id, k.dostepny]))
  return produkt.warianty.map((wariant) => {
    const parametry = new URLSearchParams()
    if (wariant.kolorId) parametry.set('kolor', wariant.kolorId)
    if (wariant.rozmiarId) parametry.set('rozmiar', wariant.rozmiarId)
    const zapytanie = parametry.toString()
    const dostepny = wariant.kolorId ? dostepnoscKoloru.get(wariant.kolorId) !== false : true
    return {
      '@type': 'Offer',
      name: wariant.nazwa,
      sku: String(wariant.id),
      price: naZlote(wariant.cenaGrosze),
      priceCurrency: 'PLN',
      availability: dostepny ? W_SPRZEDAZY : BRAK,
      itemCondition: NOWY,
      url: zapytanie ? `${adres}?${zapytanie}` : adres,
      seller: sprzedawca,
    }
  })
}

/** Opis produktu dla wyszukiwarek: nazwa, zdjęcia, zakres cen i oferty wariantów, dostępność. */
export function jsonLdProduktu(
  produkt: Produkt,
  ustawienia: Pick<Ustawienia, 'nazwa'>,
  adresBazowy: string,
): Record<string, unknown> {
  const baza = bezUkosnika(adresBazowy)
  const ceny =
    produkt.warianty.length > 0
      ? produkt.warianty.map((w) => w.cenaGrosze)
      : [produkt.cenaBazowaGrosze]
  const adres = `${baza}/produkt/${encodeURIComponent(produkt.slug)}`
  const sprzedawca = { '@type': 'Organization', name: ustawienia.nazwa, url: `${baza}/` }
  const oferty = ofertyWariantow(produkt, adres, sprzedawca)
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: produkt.nazwa,
    description: produkt.krotkiOpis ?? produkt.opis[0] ?? produkt.nazwa,
    // Pusta lista zdjęć to błąd w testerze wyników z elementami rozszerzonymi — wtedy bez pola.
    ...(produkt.zdjecia.length > 0
      ? { image: produkt.zdjecia.map((z) => new URL(z.url, `${baza}/`).href) }
      : {}),
    ...(produkt.kategoria ? { category: produkt.kategoria.nazwa } : {}),
    ...(produkt.material ? { material: produkt.material } : {}),
    brand: { '@type': 'Brand', name: ustawienia.nazwa },
    url: adres,
    offers: {
      '@type': 'AggregateOffer',
      priceCurrency: 'PLN',
      lowPrice: naZlote(Math.min(...ceny)),
      highPrice: naZlote(Math.max(...ceny)),
      offerCount: Math.max(produkt.warianty.length, 1),
      availability: czyWszystkoNiedostepne(produkt) ? BRAK : W_SPRZEDAZY,
      itemCondition: NOWY,
      url: adres,
      seller: sprzedawca,
      ...(oferty.length > 0 ? { offers: oferty } : {}),
    },
  }
}

/** Ścieżka okruszków produktu: strona główna → sklep → kategoria (jeśli jest) → produkt. */
export function jsonLdOkruszkowProduktu(
  produkt: Pick<Produkt, 'nazwa' | 'slug' | 'kategoria'>,
  adresBazowy: string,
): Record<string, unknown> {
  const baza = bezUkosnika(adresBazowy)
  const kroki: { nazwa: string; adres: string }[] = [
    { nazwa: 'Strona główna', adres: `${baza}/` },
    { nazwa: 'Sklep', adres: `${baza}${adresKatalogu({})}` },
    ...(produkt.kategoria
      ? [
          {
            nazwa: produkt.kategoria.nazwa,
            adres: `${baza}${adresKatalogu({ kategoria: produkt.kategoria.slug })}`,
          },
        ]
      : []),
    { nazwa: produkt.nazwa, adres: `${baza}/produkt/${encodeURIComponent(produkt.slug)}` },
  ]
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: kroki.map((krok, numer) => ({
      '@type': 'ListItem',
      position: numer + 1,
      name: krok.nazwa,
      item: krok.adres,
    })),
  }
}

const WZOR_NAZWY_INSTAGRAMA = /^@?([A-Za-z0-9._]{1,30})$/

/** Tylko adresy https: (te same zasady co odnośniki na stronie Kontakt). */
function adresHttps(wpis: string): string | null {
  try {
    const url = new URL(wpis.trim())
    return url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

/** Profile sklepu z ustawień (Discord, Instagram) jako pełne adresy https. */
export function profileSpolecznosciowe(
  ustawienia: Pick<Ustawienia, 'discord' | 'instagram'>,
): string[] {
  const instagram = ustawienia.instagram?.trim() ?? ''
  const nazwaInstagrama = WZOR_NAZWY_INSTAGRAMA.exec(instagram)?.[1]
  const adresy = [
    ustawienia.discord ? adresHttps(ustawienia.discord) : null,
    nazwaInstagrama
      ? `https://www.instagram.com/${nazwaInstagrama}/`
      : instagram
        ? adresHttps(instagram)
        : null,
  ]
  return adresy.filter((a): a is string => a !== null)
}

/** Sklep jako organizacja: nazwa, adres, e-mail i profile — to samo, co widać w stopce i na Kontakcie. */
export function jsonLdOrganizacji(
  ustawienia: Pick<Ustawienia, 'nazwa' | 'email' | 'discord' | 'instagram'>,
  adresBazowy: string,
): Record<string, unknown> {
  const baza = bezUkosnika(adresBazowy)
  const email = ustawienia.email?.trim() ?? ''
  const profile = profileSpolecznosciowe(ustawienia)
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${baza}/#organizacja`,
    name: ustawienia.nazwa,
    url: `${baza}/`,
    ...(adresPoczty(email) ? { email } : {}),
    ...(profile.length > 0 ? { sameAs: profile } : {}),
  }
}

/** Witryna sklepu (nazwa w wynikach wyszukiwania), z odnośnikiem do organizacji. */
export function jsonLdWitryny(
  ustawienia: Pick<Ustawienia, 'nazwa' | 'opis' | 'podpis'>,
  adresBazowy: string,
): Record<string, unknown> {
  const baza = bezUkosnika(adresBazowy)
  const opis = ustawienia.opis || ustawienia.podpis
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: ustawienia.nazwa,
    url: `${baza}/`,
    inLanguage: 'pl-PL',
    ...(opis ? { description: opis } : {}),
    publisher: { '@id': `${baza}/#organizacja` },
  }
}

/** Pytania i odpowiedzi ze strony głównej; bez pytań nie ma czego opisywać (null). */
export function jsonLdPytan(
  pytania: Pick<Pytanie, 'pytanie' | 'odpowiedz'>[],
): Record<string, unknown> | null {
  const pelne = pytania.filter((p) => p.pytanie.trim() && p.odpowiedz.trim())
  if (pelne.length === 0) return null
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: pelne.map((p) => ({
      '@type': 'Question',
      name: p.pytanie,
      acceptedAnswer: { '@type': 'Answer', text: p.odpowiedz },
    })),
  }
}
