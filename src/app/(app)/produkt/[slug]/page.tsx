import { Plus } from 'lucide-react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { Ikona } from '@/components/sklep/Ikona'
import { OpinieProduktu } from '@/components/sklep/opinie/OpinieProduktu'
import { KartaProduktu } from '@/components/sklep/produkt/KartaProduktu'
import { WidokProduktu } from '@/components/sklep/produkt/WidokProduktu'
import { pobierzOpinieProduktu } from '@/lib/opinie'
import { ocenaJsonLd } from '@/lib/opinie/jsonld'
import { pobierzDostawy, pobierzProdukt, pobierzProdukty, pobierzUstawienia } from '@/lib/sklep'
import { czasIMiejsceDostawy, zdanieOOdstapieniu } from '@/lib/sklep/dokumenty'
import { terminNaStronieProduktu } from '@/lib/sklep/terminNaWitrynie'
import { bezpiecznyJson, jsonLdOkruszkowProduktu, jsonLdProduktu } from '@/lib/sklep/jsonld'
import { metadaneProduktu } from '@/lib/sklep/metadane'
import {
  bezSierotek,
  formatujCzasDruku,
  formatujWage,
  formatujWarstwe,
  formatujWymiary,
} from '@/lib/sklep/tekst'
import type { Dostawy, Produkt } from '@/lib/sklep/typy'
import { formatujCene } from '@/lib/sklep/waluta'
import { kolorNaPoczatek } from '@/lib/sklep/wybor'
import { getServerSideURL } from '@/utilities/getURL'

interface WlasciwosciStrony {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

const ILE_INNYCH = 4

const pierwszy = (wartosc: string | string[] | undefined): string | undefined =>
  Array.isArray(wartosc) ? wartosc[0] : wartosc

export async function generateMetadata({ params }: WlasciwosciStrony): Promise<Metadata> {
  const { slug } = await params
  const [produkt, ustawienia] = await Promise.all([pobierzProdukt(slug), pobierzUstawienia()])
  if (!produkt) return { title: 'Nie ma takiej rzeczy' }
  return metadaneProduktu(produkt, ustawienia.nazwa)
}

function wierszeSpecyfikacji(produkt: Produkt): [string, string][] {
  const pierwszyRozmiar = produkt.rozmiary[0]
  const wiersze: [string, string | null][] = [
    ['Materiał', produkt.material],
    [
      `Wymiary${pierwszyRozmiar ? ` (${pierwszyRozmiar.nazwa})` : ''}`,
      formatujWymiary(produkt.wymiaryMm),
    ],
    ['Waga', produkt.wagaG === null ? null : formatujWage(produkt.wagaG)],
    ['Wysokość warstwy', produkt.warstwaMm === null ? null : formatujWarstwe(produkt.warstwaMm)],
    ['Czas druku', produkt.czasDrukuH === null ? null : formatujCzasDruku(produkt.czasDrukuH)],
    ['Kolory do wyboru', produkt.kolory.length > 0 ? String(produkt.kolory.length) : null],
  ]
  return wiersze.filter((wiersz): wiersz is [string, string] => wiersz[1] !== null)
}

function DostawaIZwroty({ dostawy, zwroty }: { dostawy: Dostawy; zwroty: string }) {
  return (
    <>
      <ul className="dostawy">
        {dostawy.metody.map((dostawa) => (
          <li key={dostawa.id}>
            <span className="dostawy__nazwa">{dostawa.nazwa}</span>
            <span className="dostawy__cena">
              {dostawa.cenaGrosze > 0 ? formatujCene(dostawa.cenaGrosze) : 'bez opłat'}
            </span>
            <span className="dostawy__czas">{czasIMiejsceDostawy(dostawa)}</span>
          </li>
        ))}
      </ul>
      {dostawy.darmowaOdGroszy !== null && dostawy.darmowaOdGroszy > 0 && (
        <p>{bezSierotek(`Od ${formatujCene(dostawy.darmowaOdGroszy)} dostawa jest darmowa.`)}</p>
      )}
      <p>{bezSierotek(zwroty)}</p>
      <p>
        <Link href="/zwroty">Zwroty i reklamacje</Link>
      </p>
    </>
  )
}

export default async function StronaProduktu({ params, searchParams }: WlasciwosciStrony) {
  const [{ slug }, parametry] = await Promise.all([params, searchParams])
  const produkt = await pobierzProdukt(slug)
  if (!produkt) notFound()

  const [ustawienia, dostawy, wszystkie, opinie] = await Promise.all([
    pobierzUstawienia(),
    pobierzDostawy(),
    pobierzProdukty(),
    pobierzOpinieProduktu(produkt.id),
  ])

  const kolorZAdresu = pierwszy(parametry.kolor)
  const rozmiarZAdresu = pierwszy(parametry.rozmiar)
  const kolorNaStart = kolorNaPoczatek(produkt.kolory, kolorZAdresu)?.id ?? null
  const rozmiarNaStart =
    produkt.rozmiary.find((r) => r.id === rozmiarZAdresu)?.id ?? produkt.rozmiary[0]?.id ?? null

  const platne = dostawy.metody.filter((d) => d.cenaGrosze > 0).map((d) => d.cenaGrosze)
  const { odDni, doDni } = ustawienia.czasRealizacji
  const dopisekODostawie =
    platne.length > 0
      ? `Dostawa od ${formatujCene(Math.min(...platne))}${dostawy.darmowaOdGroszy ? `, a od ${formatujCene(dostawy.darmowaOdGroszy)} za darmo` : ''}.`
      : 'Dostawa bez opłat.'
  // Liczba dni z ustawień — ta sama co na stronie Zwroty i reklamacje (nie z treści pytań).
  const zwroty = zdanieOOdstapieniu(ustawienia.zwroty, ustawienia.tresci.drukZPliku)
  const termin = await terminNaStronieProduktu(ustawienia)
  const kategoria = produkt.kategoria?.slug
  const inne = [
    ...wszystkie.filter((p) => p.slug !== produkt.slug && p.kategoria?.slug === kategoria),
    ...wszystkie.filter((p) => p.slug !== produkt.slug && p.kategoria?.slug !== kategoria),
  ].slice(0, ILE_INNYCH)
  const specyfikacja = wierszeSpecyfikacji(produkt)

  return (
    <>
      {/* Treść przechodzi przez bezpiecznyJson: znaki <, > i & są zapisane jako \uXXXX. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: bezpiecznyJson({
            ...jsonLdProduktu(produkt, ustawienia, getServerSideURL()),
            ...ocenaJsonLd(opinie),
          }),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: bezpiecznyJson(jsonLdOkruszkowProduktu(produkt, getServerSideURL())),
        }}
      />

      <WidokProduktu
        key={produkt.slug}
        produkt={produkt}
        kolorNaStart={kolorNaStart}
        rozmiarNaStart={rozmiarNaStart}
        dopisekOTerminie={`Drukujemy po zamówieniu. ${termin ?? `Wysyłamy w ${odDni}–${doDni} dni roboczych.`}`}
        dopisekODostawie={dopisekODostawie}
      >
        <div className="harmonijka">
          {produkt.opis.length > 0 && (
            <details className="harmonijka__pozycja" open>
              <summary className="harmonijka__tytul">
                Opis
                <Ikona znak={Plus} />
              </summary>
              <div className="harmonijka__tresc">
                {produkt.opis.map((akapit, numer) => (
                  <p key={numer}>{bezSierotek(akapit)}</p>
                ))}
              </div>
            </details>
          )}
          {specyfikacja.length > 0 && (
            <details className="harmonijka__pozycja">
              <summary className="harmonijka__tytul">
                Specyfikacja
                <Ikona znak={Plus} />
              </summary>
              <div className="harmonijka__tresc">
                <table className="spec">
                  <tbody>
                    {specyfikacja.map(([nazwa, wartosc]) => (
                      <tr key={nazwa}>
                        <th scope="row">{nazwa}</th>
                        <td>{wartosc}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
          <details className="harmonijka__pozycja">
            <summary className="harmonijka__tytul">
              Dostawa i zwroty
              <Ikona znak={Plus} />
            </summary>
            <div className="harmonijka__tresc">
              <DostawaIZwroty dostawy={dostawy} zwroty={zwroty} />
            </div>
          </details>
        </div>
      </WidokProduktu>

      <OpinieProduktu opinie={opinie} />

      {inne.length > 0 && (
        <section className="ramka sekcja" aria-labelledby="inne-tytul">
          <div className="sekcja__glowka">
            <h2 className="tytul-sekcji" id="inne-tytul">
              Zobacz też
            </h2>
          </div>
          <ul className="siatka siatka--rzad">
            {inne.map((inny) => (
              <KartaProduktu key={inny.id} produkt={inny} />
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
