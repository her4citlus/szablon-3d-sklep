import { Search } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'

import { Ikona } from '@/components/sklep/Ikona'
import { PoleSortowania } from '@/components/sklep/katalog/PoleSortowania'
import { KartaProduktu } from '@/components/sklep/produkt/KartaProduktu'
import { pobierzKategorie, pobierzProdukty } from '@/lib/sklep'
import { adresKatalogu, filtryZParametrow, saFiltry, SORTOWANIA } from '@/lib/sklep/filtry'
import { przytnijOpis } from '@/lib/sklep/metadane'
import { odmiana } from '@/lib/sklep/tekst'
import type { FiltryProduktow } from '@/lib/sklep/typy'

type ParametryAdresu = Promise<Record<string, string | string[] | undefined>>

const KAFLE_NA_GORZE = 4

export async function generateMetadata({
  searchParams,
}: {
  searchParams: ParametryAdresu
}): Promise<Metadata> {
  const filtry = filtryZParametrow(await searchParams)
  const kategorie = await pobierzKategorie()
  const kategoria = kategorie.find((k) => k.slug === filtry.kategoria)
  // Kategoria bez opisu dostaje własny tytuł i opis z nazwą, żeby strony kategorii się różniły.
  const bezOpisu = kategoria && !kategoria.opis
  const tytul = kategoria
    ? `${kategoria.nazwa}${bezOpisu ? ' – druk 3D na zamówienie' : ''}`
    : 'Wszystkie rzeczy'
  const opis = kategoria
    ? (kategoria.opis ||
      `${kategoria.nazwa}: rzeczy drukowane w 3D na zamówienie, w wybranym kolorze filamentu.`)
    : 'Wszystkie rzeczy drukowane na zamówienie w wybranym kolorze.'
  return {
    title: tytul,
    description: przytnijOpis(opis),
    // Jedna strona katalogu dla wyszukiwarek; filtry i sortowanie to tylko jej widoki.
    alternates: { canonical: adresKatalogu({ kategoria: kategoria?.slug }) },
    robots: filtry.szukaj || filtry.material || filtry.sortuj ? { index: false } : undefined,
  }
}

export default async function Katalog({ searchParams }: { searchParams: ParametryAdresu }) {
  const filtry = filtryZParametrow(await searchParams)
  const [kategorie, wszystkie, produkty] = await Promise.all([
    pobierzKategorie(),
    pobierzProdukty(),
    pobierzProdukty(filtry),
  ])
  const materialy = [...new Set(wszystkie.map((p) => p.material).filter((m): m is string => !!m))]
    .sort((a, b) => a.localeCompare(b, 'pl'))
  const kategoria = kategorie.find((k) => k.slug === filtry.kategoria)
  const zmien = (zmiana: Partial<FiltryProduktow>) => adresKatalogu({ ...filtry, ...zmiana })

  return (
    <section className="ramka katalog" aria-labelledby="katalog-tytul">
      <div className="sekcja__glowka">
        <div>
          <h1 className="tytul-sekcji" id="katalog-tytul">
            {kategoria ? kategoria.nazwa : 'Wszystkie rzeczy'}
            <span className="sekcja__ile">{produkty.length}</span>
          </h1>
          {kategoria?.opis && <p className="katalog__opis">{kategoria.opis}</p>}
        </div>
        <form className="katalog__narzedzia" action="/sklep" method="get" role="search">
          {filtry.kategoria && <input type="hidden" name="kategoria" value={filtry.kategoria} />}
          {filtry.material && <input type="hidden" name="material" value={filtry.material} />}
          <div className="pole-szukania">
            <label className="vh" htmlFor="szukaj">
              Szukaj rzeczy
            </label>
            <input
              className="pole-tekst"
              id="szukaj"
              name="szukaj"
              type="search"
              placeholder="Szukaj, np. wazon"
              defaultValue={filtry.szukaj ?? ''}
              maxLength={80}
              autoComplete="off"
            />
            <button className="pole-szukania__przycisk" type="submit" aria-label="Szukaj">
              <Ikona znak={Search} />
            </button>
          </div>
          <PoleSortowania sortowania={SORTOWANIA} wybrane={filtry.sortuj ?? 'domyslnie'} />
        </form>
      </div>

      <div className="katalog__filtry">
        <nav className="pigulki" aria-label="Kategoria">
          <Link
            className="pigulka filtr"
            href={zmien({ kategoria: undefined })}
            aria-current={filtry.kategoria ? undefined : 'true'}
          >
            Wszystko
          </Link>
          {kategorie.map((k) => (
            <Link
              key={k.slug}
              className="pigulka filtr"
              href={zmien({ kategoria: k.slug })}
              aria-current={filtry.kategoria === k.slug ? 'true' : undefined}
            >
              {k.nazwa}
            </Link>
          ))}
        </nav>
        {materialy.length > 1 && (
          <nav className="pigulki" aria-label="Materiał">
            <span className="pigulki__etykieta">Materiał</span>
            <Link
              className="pigulka filtr filtr--drugi"
              href={zmien({ material: undefined })}
              aria-current={filtry.material ? undefined : 'true'}
            >
              Każdy
            </Link>
            {materialy.map((material) => (
              <Link
                key={material}
                className="pigulka filtr filtr--drugi"
                href={zmien({ material })}
                aria-current={filtry.material === material ? 'true' : undefined}
              >
                {material}
              </Link>
            ))}
          </nav>
        )}
      </div>

      <h2 className="vh">Lista rzeczy</h2>
      {produkty.length > 0 ? (
        <ul className="siatka">
          {produkty.map((produkt, numer) => (
            <KartaProduktu key={produkt.id} produkt={produkt} czyNaGorze={numer < KAFLE_NA_GORZE} />
          ))}
        </ul>
      ) : (
        <div className="pusto" role="status">
          <p className="pusto__tytul">
            {filtry.szukaj ? `Nic nie znaleźliśmy dla „${filtry.szukaj}”.` : 'Nic nie pasuje do tych filtrów.'}
          </p>
          <p className="pusto__tekst">
            {saFiltry(filtry)
              ? `W sklepie ${odmiana(wszystkie.length, 'jest', 'są', 'jest')} ${wszystkie.length} ${odmiana(wszystkie.length, 'rzecz', 'rzeczy', 'rzeczy')}. Zmień filtr albo zobacz wszystkie.`
              : 'W sklepie nie ma jeszcze żadnych rzeczy.'}
          </p>
          {saFiltry(filtry) && (
            <Link className="przycisk przycisk--tusz" href="/sklep">
              Pokaż wszystkie rzeczy
            </Link>
          )}
        </div>
      )}
    </section>
  )
}
