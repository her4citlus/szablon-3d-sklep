'use client'

import { useCart } from '@payloadcms/plugin-ecommerce/client/react'
import { Clock, Truck } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'

import { Ikona } from '@/components/sklep/Ikona'
import { Ilosc } from '@/components/sklep/Ilosc'
import { usePoczekajNaKoszyk } from '@/components/sklep/koszyk/PorzadekKoszyka'
import { useSzuflada } from '@/components/sklep/koszyk/Szuflada'
import { PoleNapisu } from '@/components/sklep/produkt/PoleNapisu'
import { Probki } from '@/components/sklep/produkt/Probki'
import { Scena } from '@/components/sklep/produkt/Scena'
import type { TrybSceny } from '@/components/sklep/produkt/Scena'
import { adresKatalogu } from '@/lib/sklep/filtry'
import { MAKS_SZTUK_POZYCJI, pozycjeKoszyka } from '@/lib/sklep/koszyk'
import { cenaZNapisem, normalizujNapis, opisNapisu, sprawdzNapis } from '@/lib/sklep/napis'
import { bezSierotek } from '@/lib/sklep/tekst'
import type { Produkt } from '@/lib/sklep/typy'
import { formatujCene } from '@/lib/sklep/waluta'
import { zdjeciaDlaKoloru, znajdzWariant } from '@/lib/sklep/wybor'

interface WidokProduktuProps {
  produkt: Produkt
  kolorNaStart: string | null
  rozmiarNaStart: string | null
  /** Dwa krótkie dopiski pod przyciskiem: termin i dostawa (teksty z ustawień sklepu). */
  dopisekOTerminie: string
  dopisekODostawie: string
  /** Harmonijka z opisem, specyfikacją i dostawą — renderowana na serwerze. */
  children: ReactNode
}

/** Strona produktu po stronie przeglądarki: scena, wybór koloru i rozmiaru, cena, dodanie do koszyka. */
export function WidokProduktu({
  produkt,
  kolorNaStart,
  rozmiarNaStart,
  dopisekOTerminie,
  dopisekODostawie,
  children,
}: WidokProduktuProps) {
  const { cart, isLoading } = useCart()
  const poczekajNaKoszyk = usePoczekajNaKoszyk()
  const { otworz } = useSzuflada()
  const idRozmiaru = useId()
  const przyciskDodaj = useRef<HTMLButtonElement | null>(null)

  const [kolorId, ustawKolorId] = useState(kolorNaStart)
  const [rozmiarId, ustawRozmiarId] = useState(rozmiarNaStart)
  const [ilosc, ustawIlosc] = useState(1)
  const [tryb, ustawTryb] = useState<TrybSceny>('3d')
  const [czyDodaje, ustawDodaje] = useState(false)
  /** Liczba sztuk tego wyboru w koszyku sprzed dodania; `null`, gdy nic nie czeka na sprawdzenie. */
  const [sztukPrzedDodaniem, ustawSztukPrzedDodaniem] = useState<number | null>(null)
  /** Licznik udanych dodań: każde zwiększenie otwiera szufladę koszyka (w efekcie). */
  const [otwarcieSzuflady, ustawOtwarcieSzuflady] = useState(0)
  const [blad, ustawBlad] = useState<string | null>(null)
  const [czyPasekWidoczny, ustawPasek] = useState(false)
  const [napis, ustawNapis] = useState('')
  /** Brak wymaganego napisu — ustawiany dopiero przy próbie dodania do koszyka. */
  const [bladNapisu, ustawBladNapisu] = useState<string | null>(null)
  const poleNapisu = useRef<HTMLInputElement | null>(null)

  const kolor = produkt.kolory.find((k) => k.id === kolorId) ?? null
  const rozmiar = produkt.rozmiary.find((r) => r.id === rozmiarId) ?? null
  const wariant = znajdzWariant(produkt.warianty, kolorId, rozmiarId)
  const czyBrakWariantu = produkt.warianty.length > 0 && wariant === null
  // Zdarza się tylko wtedy, gdy sprzedawca oznaczył „chwilowo brak” przy wszystkich kolorach.
  const czyBrakKoloru = kolor?.dostepny === false
  const czyNieDoKupienia = czyBrakWariantu || czyBrakKoloru
  const wynikNapisu = sprawdzNapis(napis, produkt.napis)
  const napisDoKoszyka = wynikNapisu.ok ? wynikNapisu.napis : null
  // Błąd formy (za długi, złe znaki) od razu; brak wymaganego napisu dopiero po próbie dodania.
  const bladPolaNapisu = wynikNapisu.ok
    ? null
    : normalizujNapis(napis)
      ? wynikNapisu.blad
      : bladNapisu
  const cenaSztuki = cenaZNapisem(
    wariant?.cenaGrosze ?? produkt.cenaBazowaGrosze,
    produkt.napis,
    napisDoKoszyka,
  )
  const sztukWyboru = (koszyk: typeof cart): number =>
    pozycjeKoszyka(koszyk)
      .filter(
        (p) =>
          p.produktId === produkt.id &&
          (p.kolor?.id ?? null) === kolorId &&
          (p.rozmiar?.id ?? null) === rozmiarId &&
          p.napis === napisDoKoszyka,
      )
      .reduce((suma, p) => suma + p.ilosc, 0)
  const sztukTegoWyboru = sztukWyboru(cart)
  const komunikat = czyBrakKoloru
    ? `Kolor ${kolor.nazwa} jest chwilowo niedostępny.`
    : czyBrakWariantu
      ? 'Tej kombinacji koloru i rozmiaru nie ma teraz w sprzedaży.'
      : blad
  const wyborSlownie = [
    kolor?.nazwa,
    rozmiar?.nazwa,
    opisNapisu(napisDoKoszyka),
    ilosc > 1 ? `${ilosc} szt.` : null,
  ]
    .filter(Boolean)
    .join(' · ')

  // Dolny pasek zakupu (telefon) pokazuje się dopiero wtedy, gdy główny przycisk zostanie
  // przewinięty w górę — poza ekran albo pod przyklejony nagłówek. Przycisk jeszcze niżej na
  // stronie (klient do niego nie doszedł) nie włącza paska: byłyby dwa „Dodaj do koszyka” naraz.
  useEffect(() => {
    const przycisk = przyciskDodaj.current
    if (!przycisk) return
    const wysokoscNaglowka = document.querySelector<HTMLElement>('.naglowek')?.offsetHeight ?? 0
    const obserwator = new IntersectionObserver(
      ([wpis]) => {
        if (!wpis) return ustawPasek(false)
        const gornaKrawedz = wpis.rootBounds?.top ?? wysokoscNaglowka
        // Poza obszarem i górą nad jego górną krawędzią = przewinięty w górę (nie: jeszcze niżej).
        ustawPasek(!wpis.isIntersecting && wpis.boundingClientRect.top < gornaKrawedz)
      },
      { rootMargin: `-${wysokoscNaglowka}px 0px 0px 0px` },
    )
    obserwator.observe(przycisk)
    return () => obserwator.disconnect()
  }, [])

  // Wtyczka koszyka nie zgłasza błędów dodania (łapie je u siebie), więc wynik sprawdzamy sami:
  // szuflada otwiera się dopiero wtedy, gdy sztuk tego wyboru naprawdę przybyło. Wynik rozstrzygamy
  // w renderze, w którym wtyczka skończyła wczytywać koszyk (stan dopasowany w trakcie renderu,
  // React od razu renderuje od nowa), a samo otwarcie szuflady — zmiana poza Reactem — idzie w efekcie.
  if (sztukPrzedDodaniem !== null && !isLoading) {
    ustawSztukPrzedDodaniem(null)
    ustawDodaje(false)
    if (sztukTegoWyboru > sztukPrzedDodaniem) ustawOtwarcieSzuflady((n) => n + 1)
    else ustawBlad('Nie udało się dodać do koszyka. Sprawdź połączenie i spróbuj jeszcze raz.')
  }

  // Każde udane dodanie otwiera szufladę raz — także gdy React uruchomi efekt ponownie bez zmiany stanu.
  const obsluzoneOtwarcie = useRef(0)
  useEffect(() => {
    if (otwarcieSzuflady <= obsluzoneOtwarcie.current) return
    obsluzoneOtwarcie.current = otwarcieSzuflady
    otworz()
  }, [otwarcieSzuflady, otworz])

  const zapiszWAdresie = (nowyKolor: string | null, nowyRozmiar: string | null) => {
    const parametry = new URLSearchParams()
    if (nowyKolor) parametry.set('kolor', nowyKolor)
    if (nowyRozmiar && nowyRozmiar !== produkt.rozmiary[0]?.id)
      parametry.set('rozmiar', nowyRozmiar)
    const zapytanie = parametry.toString()
    window.history.replaceState(null, '', zapytanie ? `?${zapytanie}` : window.location.pathname)
  }

  const wybierzKolor = (id: string) => {
    ustawKolorId(id)
    ustawBlad(null)
    zapiszWAdresie(id, rozmiarId)
    // Gdy sklep nie ma zdjęć w tym kolorze, pokazujemy model — on przyjmuje każdy kolor.
    const czyZdjeciaWKolorze =
      zdjeciaDlaKoloru(produkt.zdjecia, id).wKolorze || id === produkt.kolory[0]?.id
    if (produkt.model3d && !czyZdjeciaWKolorze) ustawTryb('3d')
  }

  const wybierzRozmiar = (id: string) => {
    ustawRozmiarId(id)
    ustawBlad(null)
    zapiszWAdresie(kolorId, id)
  }

  const dodaj = async () => {
    if (czyDodaje || czyNieDoKupienia) return
    if (!wynikNapisu.ok) {
      ustawBladNapisu(wynikNapisu.blad)
      poleNapisu.current?.focus()
      return
    }
    ustawDodaje(true)
    ustawBlad(null)
    // Dodanie czeka, aż wtyczka wczyta koszyk, a witryna odłoży koszyk już zamówiony.
    const gotowy = await poczekajNaKoszyk()
    if (!gotowy) {
      ustawDodaje(false)
      ustawBlad('Koszyk jeszcze się wczytuje. Odśwież stronę i spróbuj jeszcze raz.')
      return
    }
    const sztukPrzed = sztukWyboru(gotowy.cart)
    const wolne = MAKS_SZTUK_POZYCJI - sztukPrzed
    if (wolne <= 0) {
      ustawDodaje(false)
      ustawBlad(
        `W koszyku jest już ${MAKS_SZTUK_POZYCJI} szt. tego wyboru. To najwięcej w jednym zamówieniu.`,
      )
      return
    }
    // Id z kontraktu to id dokumentów w bazie — ten sam typ, którego oczekuje wtyczka.
    // Napis jest osobnym polem pozycji: ten sam wariant z innym napisem to nowa pozycja koszyka.
    const pozycja = {
      product: produkt.id,
      variant: wariant?.id,
      ...(napisDoKoszyka ? { napis: napisDoKoszyka } : {}),
    } as Parameters<typeof gotowy.addItem>[0]
    await gotowy.addItem(pozycja, Math.min(ilosc, wolne))
    ustawSztukPrzedDodaniem(sztukPrzed)
  }

  return (
    <>
      <div className="ramka produkt">
        <Scena produkt={produkt} kolor={kolor} tryb={tryb} naTryb={ustawTryb} />

        <div className="panel">
          <nav aria-label="Okruszki">
            <ol className="okruszki">
              <li>
                <Link href="/sklep">Sklep</Link>
              </li>
              {produkt.kategoria && (
                <li>
                  <Link href={adresKatalogu({ kategoria: produkt.kategoria.slug })}>
                    {produkt.kategoria.nazwa}
                  </Link>
                </li>
              )}
              <li aria-current="page">{produkt.nazwa}</li>
            </ol>
          </nav>
          <h1 className="panel__nazwa">{bezSierotek(produkt.nazwa)}</h1>
          <p className="panel__cena cena" data-testid="cena-produktu">
            {formatujCene(cenaSztuki)}
          </p>
          {produkt.krotkiOpis && <p className="panel__krotko">{bezSierotek(produkt.krotkiOpis)}</p>}

          <form
            onSubmit={(zdarzenie) => {
              zdarzenie.preventDefault()
              void dodaj()
            }}
          >
            {produkt.kolory.length > 0 && (
              <div className="pole">
                <Probki
                  czyZKontraktem
                  kolory={produkt.kolory}
                  wybranyId={kolorId}
                  naWybor={wybierzKolor}
                />
              </div>
            )}
            {produkt.rozmiary.length > 0 && (
              <div className="pole" role="group" aria-labelledby={idRozmiaru}>
                <p className="etykieta" id={idRozmiaru}>
                  Rozmiar
                </p>
                <div className="segmenty">
                  {produkt.rozmiary.map((pozycja) => (
                    <button
                      key={pozycja.id}
                      className="segment"
                      type="button"
                      aria-pressed={pozycja.id === rozmiarId}
                      data-testid="wybor-rozmiaru"
                      onClick={() => wybierzRozmiar(pozycja.id)}
                    >
                      <span className="segment__tekst">
                        {pozycja.nazwa}
                        {pozycja.doplataGrosze > 0 && (
                          <span className="segment__doplata">
                            +{formatujCene(pozycja.doplataGrosze)}
                          </span>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {produkt.napis && (
              <PoleNapisu
                ref={poleNapisu}
                ustawienia={produkt.napis}
                wartosc={napis}
                blad={bladPolaNapisu}
                naZmiane={(wartosc) => {
                  ustawNapis(wartosc)
                  ustawBladNapisu(null)
                  ustawBlad(null)
                }}
              />
            )}
            <div className="kup">
              <Ilosc
                ilosc={ilosc}
                naWpisanie={ustawIlosc}
                naMniej={() => ustawIlosc((n) => Math.max(n - 1, 1))}
                naWiecej={() => ustawIlosc((n) => Math.min(n + 1, MAKS_SZTUK_POZYCJI))}
              />
              <button
                ref={przyciskDodaj}
                className="przycisk przycisk-glowny przycisk--duzy"
                type="submit"
                data-testid="dodaj-do-koszyka"
                aria-disabled={czyNieDoKupienia || undefined}
              >
                Dodaj do koszyka
                <span className="przycisk__dopisek cena">{formatujCene(cenaSztuki * ilosc)}</span>
              </button>
            </div>
            <p className="kup__stan" role="alert">
              {komunikat}
            </p>
          </form>

          <ul className="dopiski">
            <li className="dopisek">
              <Ikona znak={Clock} mala />
              <span>{bezSierotek(dopisekOTerminie)}</span>
            </li>
            <li className="dopisek">
              <Ikona znak={Truck} mala />
              <span>{bezSierotek(dopisekODostawie)}</span>
            </li>
          </ul>

          {children}
        </div>
      </div>

      <div
        className="pasek-zakupu"
        data-widoczny={czyPasekWidoczny ? '' : undefined}
        inert={!czyPasekWidoczny}
      >
        <div>
          <p className="pasek-zakupu__cena cena">{formatujCene(cenaSztuki * ilosc)}</p>
          <p
            className={`pasek-zakupu__wybor${komunikat || bladPolaNapisu ? ' pasek-zakupu__wybor--komunikat' : ''}`}
          >
            {komunikat ?? bladPolaNapisu ?? wyborSlownie}
          </p>
        </div>
        <button
          className="przycisk przycisk-glowny"
          type="button"
          aria-disabled={czyNieDoKupienia || undefined}
          onClick={() => void dodaj()}
        >
          Dodaj do koszyka
        </button>
      </div>
    </>
  )
}
