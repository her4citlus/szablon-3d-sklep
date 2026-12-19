import type { Metadata } from 'next'
import Link from 'next/link'
import type { ReactNode } from 'react'

import { pobierzUstawienia } from '@/lib/sklep'
import { adresPoczty, adresTelefonu, daneSprzedawcy } from '@/lib/sklep/sprzedawca'
import { bezSierotek } from '@/lib/sklep/tekst'

export const metadata: Metadata = {
  title: 'Kontakt',
  description: 'Jak się z nami skontaktować w sprawie zamówienia, zwrotu albo druku z własnego pliku.',
  alternates: { canonical: '/kontakt' },
}

const WZOR_NAZWY_INSTAGRAMA = /^@?([A-Za-z0-9._]{1,30})$/

/** Adres z ustawień trafia do href tylko jako https:, żeby nie przepuścić javascript: ani data:. */
function adresHttps(adres: string): URL | null {
  try {
    const url = new URL(adres)
    return url.protocol === 'https:' ? url : null
  } catch {
    return null
  }
}

/** Sama nazwa konta (np. „@warstwa.druk”) też prowadzi do profilu na Instagramie. */
function adresInstagrama(wpis: string): URL | null {
  const nazwa = WZOR_NAZWY_INSTAGRAMA.exec(wpis.trim())?.[1]
  return nazwa ? new URL(`https://www.instagram.com/${nazwa}/`) : adresHttps(wpis.trim())
}

/** Czytelny podpis odnośnika bez schematu i „www.”, np. „discord.gg/abc”. */
const podpisAdresu = (url: URL) =>
  `${url.host.replace(/^www\./, '')}${url.pathname.replace(/\/$/, '')}`

function OdnosnikZewnetrzny({ url, wpis }: { url: URL | null; wpis: string }) {
  if (!url) return <>{wpis}</>
  return (
    <a href={url.href} target="_blank" rel="noopener noreferrer">
      {podpisAdresu(url)}
    </a>
  )
}

interface Pozycja {
  nazwa: string
  wartosc: ReactNode
}

export default async function Kontakt() {
  const { email, telefon, sprzedawca, discord, instagram, czasOdpowiedzi, tresci } =
    await pobierzUstawienia()
  const adresDoPoczty = adresPoczty(email)
  const adresDoDzwonienia = telefon ? adresTelefonu(telefon) : null

  const pozycje: Pozycja[] = [
    // Puste pole w ustawieniach = brak pozycji (bez nawiasów do uzupełnienia na stronie sklepu).
    ...(email
      ? [{ nazwa: 'E-mail', wartosc: adresDoPoczty ? <a href={adresDoPoczty}>{email}</a> : email }]
      : []),
    ...(telefon
      ? [
          {
            nazwa: 'Telefon',
            wartosc: adresDoDzwonienia ? <a href={adresDoDzwonienia}>{telefon}</a> : telefon,
          },
        ]
      : []),
    ...(discord
      ? [{ nazwa: 'Discord', wartosc: <OdnosnikZewnetrzny url={adresHttps(discord.trim())} wpis={discord} /> }]
      : []),
    ...(instagram
      ? [{ nazwa: 'Instagram', wartosc: <OdnosnikZewnetrzny url={adresInstagrama(instagram)} wpis={instagram} /> }]
      : []),
    ...(czasOdpowiedzi ? [{ nazwa: 'Czas odpowiedzi', wartosc: czasOdpowiedzi }] : []),
    ...(sprzedawca ? [{ nazwa: 'Sprzedawca', wartosc: daneSprzedawcy(sprzedawca) }] : []),
    {
      nazwa: 'Zwroty i reklamacje',
      wartosc: <Link href="/zwroty">Jak odesłać rzecz albo zgłosić usterkę</Link>,
    },
  ]

  return (
    <div className="ramka strona">
      <div className="dwudzial">
        <header className="strona__glowka">
          <h1 className="strona__tytul">Kontakt</h1>
          <p className="strona__wstep">
            {bezSierotek(
              'Najprościej napisać e-mail. Jeśli piszesz o złożonym zamówieniu, podaj jego numer — odpowiemy szybciej.',
            )}
          </p>
        </header>

        <div>
          <dl className="dane">
            {pozycje.map((pozycja) => (
              <div key={pozycja.nazwa}>
                <dt>{pozycja.nazwa}</dt>
                <dd>{pozycja.wartosc}</dd>
              </div>
            ))}
          </dl>

          <div className="tresc strona__dalej">
            <h2>Zanim napiszesz</h2>
            <ul>
              <li>
                {bezSierotek(
                  'Odpowiedzi na częste pytania o kolory, czas druku i dostawę są w ',
                )}
                <Link href="/#pytania">pytaniach i odpowiedziach</Link>.
              </li>
              {tresci.drukZPliku && (
                <li>
                  {bezSierotek('Chcesz wydruk z własnego pliku STL lub 3MF? Zobacz, ')}
                  <Link href="/#wlasny-plik">jak zamówić druk z pliku</Link>.
                </li>
              )}
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}
