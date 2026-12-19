import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cache } from 'react'

import { OdnosnikSledzenia } from '@/components/sklep/zamowienie/OdnosnikSledzenia'
import { DanePrzelewu } from '@/components/sklep/zamowienie/DanePrzelewu'
import { PozycjeZamowienia } from '@/components/sklep/konto/PozycjeZamowienia'
import { formatujDate, tytulZamowienia } from '@/components/sklep/konto/formaty'
import { etykietaDostawy } from '@/lib/kody/widok'
import { dodatkiZamowieniaKlienta, wymagajKlienta } from '@/lib/sklep/konto'
import { formatujCene } from '@/lib/sklep/waluta'
import { pobierzZamowienie, type ZamowienieWidok } from '@/lib/zamowienie'

type Parametry = Promise<{ id: string }>

// Jedno zapytanie na żądanie: tytuł strony i treść korzystają z tego samego odczytu.
const zamowienieDoStrony = cache((id: string) => pobierzZamowienie(id))

export async function generateMetadata({ params }: { params: Parametry }): Promise<Metadata> {
  const { id } = await params
  const zamowienie = await zamowienieDoStrony(id)
  return {
    title: zamowienie ? tytulZamowienia(zamowienie) : 'Zamówienie',
    robots: { index: false, follow: false },
  }
}

function linieAdresu(adres: ZamowienieWidok['adres']): string[] {
  return [
    [adres.imie, adres.nazwisko].filter(Boolean).join(' '),
    adres.firma ?? '',
    adres.ulica ?? '',
    [adres.kodPocztowy, adres.miasto].filter(Boolean).join(' '),
    adres.telefon ? `tel. ${adres.telefon}` : '',
  ].filter(Boolean)
}

function opisPlatnosci({ platnosc }: ZamowienieWidok): string | null {
  if (!platnosc.nazwaDostawcy) return null
  if (!platnosc.oplacone) return platnosc.nazwaDostawcy
  const kiedy = formatujDate(platnosc.potwierdzonoO)
  return `${platnosc.nazwaDostawcy}, opłacone${kiedy ? ` ${kiedy}` : ''}`
}

function opisDostawy({ dostawa }: ZamowienieWidok): string | null {
  if (!dostawa.nazwa) return null
  return dostawa.kodPunktu ? `${dostawa.nazwa}, punkt ${dostawa.kodPunktu}` : dostawa.nazwa
}

export default async function Zamowienie({ params }: { params: Parametry }) {
  const { id } = await params
  const sesja = await wymagajKlienta(`/konto/zamowienia/${encodeURIComponent(id)}`)
  // Konto pokazuje tylko własne zamówienia klienta (także administratorowi) — stąd oba warunki.
  const [zamowienie, dodatki] = await Promise.all([
    zamowienieDoStrony(id),
    dodatkiZamowieniaKlienta(sesja, id),
  ])
  if (!zamowienie || !dodatki) notFound()

  const przesylka = linieAdresu(zamowienie.adres)
  const platnosc = opisPlatnosci(zamowienie)
  const dostawa = opisDostawy(zamowienie)
  const numerPrzesylki = dodatki.przesylka
    ? [dodatki.przesylka.przewoznik, dodatki.przesylka.numer].filter(Boolean).join(', ')
    : null

  return (
    <>
      <header className="strona__glowka">
        <p className="konto__powrot">
          <Link className="odnosnik odnosnik--dotyk" href="/konto/zamowienia">
            Wszystkie zamówienia
          </Link>
        </p>
        <h1 className="strona__tytul">{tytulZamowienia(zamowienie)}</h1>
      </header>

      <dl className="dane">
        <div>
          <dt>Złożone</dt>
          <dd>
            <time dateTime={zamowienie.utworzono}>{formatujDate(zamowienie.utworzono)}</time>
          </dd>
        </div>
        <div>
          <dt>Stan</dt>
          <dd>
            <span className="stan">{zamowienie.statusOpis}</span>
          </dd>
        </div>
        {platnosc && (
          <div>
            <dt>Płatność</dt>
            <dd>{platnosc}</dd>
          </div>
        )}
        {dostawa && (
          <div>
            <dt>Dostawa</dt>
            <dd>{dostawa}</dd>
          </div>
        )}
        {numerPrzesylki && (
          <div>
            <dt>Przesyłka</dt>
            <dd className="konto__rachunek">{numerPrzesylki}</dd>
            {dodatki.przesylka?.adresSledzenia && (
              <dd>
                <OdnosnikSledzenia adres={dodatki.przesylka.adresSledzenia} />
              </dd>
            )}
          </div>
        )}
      </dl>

      {zamowienie.instrukcjaPrzelewu && <DanePrzelewu instrukcja={zamowienie.instrukcjaPrzelewu} />}

      <section aria-labelledby="zamowienie-rzeczy">
        <h2 className="konto__podtytul" id="zamowienie-rzeczy">
          Rzeczy
        </h2>
        <PozycjeZamowienia pozycje={zamowienie.pozycje} produkty={dodatki.produkty} />
        <dl className="konto__suma">
          <div>
            <dt>Produkty</dt>
            <dd>{formatujCene(zamowienie.kwotaPozycjiGrosze)}</dd>
          </div>
          <div>
            <dt>{etykietaDostawy(zamowienie.kodRabatowy)}</dt>
            <dd>{formatujCene(zamowienie.kwotaDostawyGrosze)}</dd>
          </div>
          <div className="konto__suma-razem">
            <dt>Razem</dt>
            <dd>{formatujCene(zamowienie.kwotaRazemGrosze)}</dd>
          </div>
        </dl>
      </section>

      {zamowienie.uwagi && (
        <section aria-labelledby="zamowienie-uwagi">
          <h2 className="konto__podtytul" id="zamowienie-uwagi">
            Uwagi do zamówienia
          </h2>
          <p className="konto__uwagi">{zamowienie.uwagi}</p>
        </section>
      )}

      {przesylka.length > 0 && (
        <section aria-labelledby="zamowienie-adres">
          <h2 className="konto__podtytul" id="zamowienie-adres">
            Adres dostawy
          </h2>
          <address className="konto__adres">
            {przesylka.map((linia, numer) => (
              <span key={numer}>{linia}</span>
            ))}
          </address>
        </section>
      )}
    </>
  )
}
