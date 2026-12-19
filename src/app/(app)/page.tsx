import { ArrowRight, Plus } from 'lucide-react'
import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'

import { GoraProdukt } from '@/components/sklep/glowna/GoraProdukt'
import { Ikona } from '@/components/sklep/Ikona'
import { KartaProduktu } from '@/components/sklep/produkt/KartaProduktu'
import { Poczta } from '@/components/sklep/uklad/Poczta'
import {
  pobierzDostawy,
  pobierzKategorie,
  pobierzProdukt,
  pobierzProdukty,
  pobierzPytania,
  pobierzUstawienia,
} from '@/lib/sklep'
import { pobierzDaneDrukuZPliku } from '@/lib/drukZPliku/dane'
import { adresKatalogu } from '@/lib/sklep/filtry'
import { bezpiecznyJson, jsonLdOrganizacji, jsonLdPytan, jsonLdWitryny } from '@/lib/sklep/jsonld'
import { adresPoczty } from '@/lib/sklep/sprzedawca'
import { bezSierotek, odmiana } from '@/lib/sklep/tekst'
import { hasloStrony, podtytulStrony, wstepJakToDziala } from '@/lib/sklep/tresci'
import type { Dostawy, Kategoria, ProduktSkrot, Pytanie, Ustawienia } from '@/lib/sklep/typy'
import { formatujCene } from '@/lib/sklep/waluta'
import { najjasniejszyKolor } from '@/lib/sklep/wybor'
import { getServerSideURL } from '@/utilities/getURL'

export const metadata: Metadata = {
  alternates: { canonical: '/' },
}

/** Dane strukturalne strony głównej: organizacja, witryna i pytania (każdy blok osobno). */
function DaneStrukturalne({ ustawienia, pytania }: { ustawienia: Ustawienia; pytania: Pytanie[] }) {
  const adres = getServerSideURL()
  const bloki = [
    jsonLdOrganizacji(ustawienia, adres),
    jsonLdWitryny(ustawienia, adres),
    jsonLdPytan(pytania),
  ].filter((blok): blok is Record<string, unknown> => blok !== null)
  return bloki.map((blok) => (
    // Treść przechodzi przez bezpiecznyJson: znaki <, > i & są zapisane jako \uXXXX.
    <script
      key={String(blok['@type'])}
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: bezpiecznyJson(blok) }}
    />
  ))
}

/** Ile kafli widać bez przewijania na szerokim ekranie — te ładują zdjęcia od razu. */
const KAFLE_NA_GORZE = 4

/** Kafli kategorii na stronie głównej (docs/KIERUNEK.md: trzy kafle z dużym napisem). */
const KAFLE_KATEGORII = 3

/**
 * Kafle kategorii: duża nazwa i zdjęcie pierwszego produktu z kategorii. Tylko kategorie,
 * w których coś jest; przy mniej niż dwóch kaflach sekcja nie ma sensu (pigułki wystarczą).
 */
function KafleKategorii({
  kategorie,
  produkty,
}: {
  kategorie: Kategoria[]
  produkty: ProduktSkrot[]
}) {
  const kafle = kategorie
    .map((kategoria) => ({
      kategoria,
      zdjecie: produkty.find((p) => p.kategoria?.slug === kategoria.slug)?.zdjecia[0] ?? null,
      ile: produkty.filter((p) => p.kategoria?.slug === kategoria.slug).length,
    }))
    .filter((kafel) => kafel.ile > 0)
    .slice(0, KAFLE_KATEGORII)
  if (kafle.length < 2) return null
  return (
    <section className="ramka sekcja sekcja--blisko" aria-labelledby="kategorie-tytul">
      <h2 className="vh" id="kategorie-tytul">
        Kategorie
      </h2>
      <ul className="kategorie">
        {kafle.map(({ kategoria, zdjecie, ile }) => (
          <li key={kategoria.slug}>
            <Link className="kategoria" href={adresKatalogu({ kategoria: kategoria.slug })}>
              <span className="kategoria__nazwa">{kategoria.nazwa}</span>
              <span className="kategoria__ile">{ile}</span>
              {zdjecie && (
                <Image
                  className="kategoria__zdjecie"
                  src={zdjecie.url}
                  alt=""
                  width={zdjecie.szerokosc ?? 1000}
                  height={zdjecie.wysokosc ?? 1000}
                  sizes="(max-width: 759px) 50vw, 20vw"
                  quality={90}
                  loading="lazy"
                />
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

function krokiZamowienia(produkty: ProduktSkrot[], ustawienia: Ustawienia, dostawy: Dostawy) {
  const liczbyKolorow = produkty.map((p) => p.kolory.length).filter((n) => n > 0)
  const najmniej = liczbyKolorow.length > 0 ? Math.min(...liczbyKolorow) : 0
  const najwiecej = liczbyKolorow.length > 0 ? Math.max(...liczbyKolorow) : 0
  const zakresKolorow = najmniej === najwiecej ? `${najwiecej}` : `od ${najmniej} do ${najwiecej}`
  // „od 3 do 4 kolorów” (dopełniacz po „do”), ale „4 kolory”, „5 kolorów”.
  const slowoKolor =
    najmniej === najwiecej ? odmiana(najwiecej, 'kolor', 'kolory', 'kolorów') : 'kolorów'
  const dostawa = dostawy.metody.find((d) => d.cenaGrosze > 0) ?? dostawy.metody[0]
  const { odDni, doDni } = ustawienia.czasRealizacji
  const oDarmowej = dostawy.darmowaOdGroszy
    ? `, a od ${formatujCene(dostawy.darmowaOdGroszy)} dostawa jest darmowa`
    : ''
  const oDostawie = dostawa
    ? `${dostawa.nazwa} kosztuje ${formatujCene(dostawa.cenaGrosze)}${oDarmowej}. Paczka idzie ${dostawa.czas}.`
    : 'Sposób dostawy wybierzesz przy zamówieniu.'
  return [
    {
      tytul: 'Wybierasz rzecz i kolor',
      tekst:
        najwiecej > 0
          ? `Każdy produkt ma ${zakresKolorow} ${slowoKolor} filamentu. Kolor sprawdzisz na obracanym modelu, zanim zamówisz.`
          : 'Kolor sprawdzisz na obracanym modelu, zanim zamówisz.',
    },
    {
      tytul: 'Drukujemy po zamówieniu',
      tekst: `Druk i kontrola zajmują ${odDni}–${doDni} dni roboczych. Przy większych zamówieniach podajemy termin w wiadomości.`,
    },
    { tytul: 'Wysyłamy paczkę', tekst: oDostawie },
  ]
}

export default async function StronaGlowna() {
  const [ustawienia, kategorie, produkty, dostawy, pytania, formularzDruku] = await Promise.all([
    pobierzUstawienia(),
    pobierzKategorie(),
    pobierzProdukty(),
    pobierzDostawy(),
    pobierzPytania(),
    pobierzDaneDrukuZPliku(),
  ])
  const produktNaGorze = produkty[0] ? await pobierzProdukt(produkty[0].slug) : null
  const { drukZPliku, oPracowni } = ustawienia.tresci
  const poczta = ustawienia.email
  const adresDoPoczty = adresPoczty(poczta)
  // Włączony formularz „Druk z Twojego pliku” zastępuje e-mail w sprawie wydruku.
  const adresPocztyOWydruk = formularzDruku.przyjmuje
    ? '/druk-z-pliku'
    : adresDoPoczty
      ? `${adresDoPoczty}?subject=${encodeURIComponent('Wydruk z własnego pliku')}`
      : '/kontakt'

  return (
    <>
      <DaneStrukturalne ustawienia={ustawienia} pytania={pytania} />
      <section className="ramka gora" aria-labelledby="gora-tytul">
        <div className="gora__tekst">
          <div>
            <h1 className="gora__tytul" id="gora-tytul">
              {bezSierotek(hasloStrony(ustawienia))}
            </h1>
            <p className="gora__opis">{bezSierotek(podtytulStrony(ustawienia))}</p>
          </div>
          <div>
            <Link className="przycisk przycisk--tusz przycisk--duzy" href="/sklep">
              Zobacz rzeczy
            </Link>
          </div>
        </div>
        {produktNaGorze && (
          <GoraProdukt
            produkt={produktNaGorze}
            kolorNaStart={
              (
                najjasniejszyKolor(produktNaGorze.kolory.filter((k) => k.dostepny)) ??
                najjasniejszyKolor(produktNaGorze.kolory)
              )?.id ?? null
            }
          />
        )}
      </section>

      <section className="ramka sekcja" id="rzeczy" aria-labelledby="rzeczy-tytul">
        <div className="sekcja__glowka">
          <h2 className="tytul-sekcji" id="rzeczy-tytul">
            Wszystkie rzeczy<span className="sekcja__ile">{produkty.length}</span>
          </h2>
          <nav className="pigulki" aria-label="Kategorie">
            <Link className="pigulka filtr" href="/sklep" aria-current="true">
              Wszystko
            </Link>
            {kategorie.map((kategoria) => (
              <Link
                key={kategoria.slug}
                className="pigulka filtr"
                href={adresKatalogu({ kategoria: kategoria.slug })}
              >
                {kategoria.nazwa}
              </Link>
            ))}
          </nav>
        </div>
        <ul className="siatka">
          {produkty.map((produkt, numer) => (
            <KartaProduktu key={produkt.id} produkt={produkt} czyNaGorze={numer < KAFLE_NA_GORZE} />
          ))}
          {/* Dopełnia ostatni rząd, gdy liczba rzeczy nie dzieli się przez liczbę kolumn. */}
          {drukZPliku && (
            <li className="siatka__dopelnienie">
              <Link className="dopelnienie" href="/#wlasny-plik">
                <span className="dopelnienie__tytul">{bezSierotek('Masz własny projekt?')}</span>
                <span className="dopelnienie__tekst">
                  {bezSierotek('Wydrukujemy go z Twojego pliku STL lub 3MF.')}
                </span>
                <Ikona znak={ArrowRight} />
              </Link>
            </li>
          )}
        </ul>
      </section>

      <KafleKategorii kategorie={kategorie} produkty={produkty} />

      <section className="ramka sekcja" id="jak-to-dziala" aria-labelledby="kroki-tytul">
        <div className="kroki-uklad">
          <div>
            <h2 className="tytul-sekcji" id="kroki-tytul">
              Jak to działa
            </h2>
            <p className="dwudzial__opis">{bezSierotek(wstepJakToDziala(ustawienia.tresci))}</p>
          </div>
          <ol className="kroki">
            {krokiZamowienia(produkty, ustawienia, dostawy).map((krok) => (
              <li className="krok" key={krok.tytul}>
                <div>
                  <h3 className="krok__tytul">{bezSierotek(krok.tytul)}</h3>
                  <p className="krok__tekst">{bezSierotek(krok.tekst)}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {drukZPliku && (
        <section className="ramka sekcja" id="wlasny-plik" aria-labelledby="pas-tytul">
          <div className="pas">
            <h2 className="tytul-sekcji pas__tytul" id="pas-tytul">
              {bezSierotek('Drukujemy też z Twojego pliku.')}
            </h2>
            <div>
              <p className="pas__tekst">
                {bezSierotek(
                  'Wyślij plik STL lub 3MF i napisz, w jakim kolorze i materiale ma być wydruk. Odpowiemy z ceną i terminem.',
                )}
              </p>
              <div className="pas__akcje">
                <a className="przycisk przycisk--papier" href={adresPocztyOWydruk}>
                  {formularzDruku.przyjmuje ? 'Wyślij plik do wyceny' : 'Napisz w sprawie wydruku'}
                </a>
                {poczta && <Poczta className="pas__poczta" email={poczta} />}
              </div>
            </div>
          </div>
        </section>
      )}

      {oPracowni.length > 0 && (
        <section className="ramka sekcja" id="o-pracowni" aria-labelledby="pracownia-tytul">
          <div className="dwudzial">
            <h2 className="tytul-sekcji" id="pracownia-tytul">
              O pracowni
            </h2>
            <div>
              {oPracowni.map((akapit, numer) => (
                <p className="dwudzial__opis" key={numer}>
                  {bezSierotek(akapit)}
                </p>
              ))}
            </div>
          </div>
        </section>
      )}

      {pytania.length > 0 && (
        <section className="ramka sekcja" id="pytania" aria-labelledby="pytania-tytul">
          <div className="dwudzial">
            <div>
              <h2 className="tytul-sekcji" id="pytania-tytul">
                Pytania i odpowiedzi
              </h2>
              <p className="dwudzial__opis">
                {poczta ? (
                  <>
                    Nie ma tu Twojego pytania? Napisz na <Poczta email={poczta} />.
                  </>
                ) : (
                  <>
                    Nie ma tu Twojego pytania? <Link href="/kontakt">Napisz do nas</Link>.
                  </>
                )}
              </p>
            </div>
            <div className="harmonijka harmonijka--duza">
              {pytania.map((pytanie) => (
                <details className="harmonijka__pozycja" name="pytania" key={pytanie.id}>
                  <summary className="harmonijka__tytul">
                    {bezSierotek(pytanie.pytanie)}
                    <Ikona znak={Plus} />
                  </summary>
                  <p className="harmonijka__tresc">{bezSierotek(pytanie.odpowiedz)}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  )
}
