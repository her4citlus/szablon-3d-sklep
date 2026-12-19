/**
 * Metadane strony produktu dla wyszukiwarek i udostępniania. Zakładka SEO z panelu ma pierwszeństwo;
 * puste pola zastępują nazwa, krótki opis (albo pierwszy akapit opisu) i pierwsze zdjęcie produktu.
 * Nazwę sklepu dopisuje szablon tytułu z `src/app/(app)/layout.tsx`.
 */
import type { Metadata } from 'next'

import type { Produkt } from './typy'

/** Mniej więcej tyle znaków opisu pokazuje Google w wynikach wyszukiwania. */
export const MAKS_DLUGOSC_OPISU = 155

const WIELOKROPEK = '…'

/**
 * Opis meta przycięty do `maks` znaków (razem z wielokropkiem) na granicy słowa. Białe znaki
 * zwija do pojedynczych spacji. Gdy pierwsze słowo jest dłuższe niż limit, tnie w środku słowa.
 */
export function przytnijOpis(tekst: string, maks: number = MAKS_DLUGOSC_OPISU): string {
  const zwiniety = tekst.replace(/\s+/g, ' ').trim()
  if (zwiniety.length <= maks) return zwiniety
  const miejsce = zwiniety.slice(0, maks - WIELOKROPEK.length + 1)
  const ostatniaSpacja = miejsce.lastIndexOf(' ')
  const ciecie = ostatniaSpacja > 0 ? miejsce.slice(0, ostatniaSpacja) : miejsce.slice(0, -1)
  // Bez przecinka, myślnika czy kropki tuż przed wielokropkiem.
  return `${ciecie.replace(/[\s,;:.\-–—]+$/, '')}${WIELOKROPEK}`
}

export function metadaneProduktu(produkt: Produkt, nazwaSklepu?: string): Metadata {
  const tytul = produkt.seo.tytul ?? produkt.nazwa
  const pelnyOpis = produkt.seo.opis ?? produkt.krotkiOpis ?? produkt.opis[0] ?? undefined
  const opis = pelnyOpis === undefined ? undefined : przytnijOpis(pelnyOpis)
  const zdjecie = produkt.seo.obraz ?? produkt.zdjecia[0]
  const adres = `/produkt/${produkt.slug}`
  return {
    title: tytul,
    description: opis,
    alternates: { canonical: adres },
    // Własny openGraph strony zastępuje cały openGraph z układu, więc powtarzamy nazwę, język i typ.
    openGraph: {
      ...(nazwaSklepu ? { siteName: nazwaSklepu } : {}),
      locale: 'pl_PL',
      type: 'website',
      title: tytul,
      description: opis,
      url: adres,
      images: zdjecie ? [{ url: zdjecie.url, alt: zdjecie.alt || produkt.nazwa }] : undefined,
    },
  }
}
