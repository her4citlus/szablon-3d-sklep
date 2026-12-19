'use client'

import { useAddresses, useEcommerce } from '@payloadcms/plugin-ecommerce/client/react'
import { useState } from 'react'

import type { Address } from '@/payload-types'

import { FormularzAdresu } from './FormularzAdresu'
import { nazwaKrajuZKodu } from './kraje'
import { Okno } from './Okno'

type Edycja = { tryb: 'nowy' } | { tryb: 'zmiana'; adres: Address } | null

function linieAdresu(adres: Address): string[] {
  const ulica = [adres.addressLine1, adres.addressLine2].filter(Boolean).join(', ')
  const miejscowosc = [adres.postalCode, adres.city].filter(Boolean).join(' ')
  return [
    adres.company ?? '',
    [ulica, miejscowosc, nazwaKrajuZKodu(adres.country)].filter(Boolean).join(', '),
    adres.phone ? `tel. ${adres.phone}` : '',
  ].filter(Boolean)
}

interface ListaAdresowProps {
  /** Adresy z serwera na pierwsze wyświetlenie (zanim wtyczka wczyta swoje). */
  poczatkowe: Address[]
}

/** Adresy klienta z wtyczki sklepu; dodawanie i zmiana w natywnym oknie. */
export function ListaAdresow({ poczatkowe }: ListaAdresowProps) {
  const { addresses } = useAddresses<Address>()
  // Wtyczka zapisuje adresy w imieniu swojej kopii klienta; bez niej zapis się nie uda.
  const { user: klientWtyczki } = useEcommerce()
  const [edycja, ustawEdycje] = useState<Edycja>(null)
  const [zapisano, ustawZapisano] = useState(false)
  // Wtyczka zostawia `undefined`, dopóki nie wczyta adresów, a także wtedy, gdy lista jest pusta.
  const adresy: Address[] = addresses ?? poczatkowe

  const zamknij = () => ustawEdycje(null)
  const otworz = (nowa: Edycja) => {
    ustawZapisano(false)
    ustawEdycje(nowa)
  }

  return (
    <>
      {adresy.length === 0 ? (
        <p>Nie masz zapisanych adresów. Dodaj adres, a podstawimy go przy następnym zamówieniu.</p>
      ) : (
        <ul className="wiersze">
          {adresy.map((adres) => {
            const osoba = [adres.firstName, adres.lastName].filter(Boolean).join(' ')
            return (
              <li className="wiersz" key={adres.id}>
                <div>
                  <p className="wiersz__tytul">{osoba || 'Adres bez nazwiska'}</p>
                  {linieAdresu(adres).map((linia, numer) => (
                    <p className="wiersz__dane" key={numer}>
                      {linia}
                    </p>
                  ))}
                </div>
                <div className="wiersz__akcje">
                  <button
                    className="przycisk przycisk--kafel przycisk--maly"
                    type="button"
                    aria-haspopup="dialog"
                    disabled={!klientWtyczki}
                    onClick={() => otworz({ tryb: 'zmiana', adres })}
                  >
                    Zmień<span className="vh"> adres: {osoba}</span>
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <p className="vh" role="status">
        {zapisano ? 'Zapisaliśmy adres.' : ''}
      </p>

      <div className="formularz__akcje">
        <button
          className="przycisk przycisk--tusz"
          type="button"
          aria-haspopup="dialog"
          disabled={!klientWtyczki}
          onClick={() => otworz({ tryb: 'nowy' })}
        >
          Dodaj adres
        </button>
      </div>

      <Okno
        otwarte={edycja !== null}
        tytul={edycja?.tryb === 'zmiana' ? 'Zmień adres' : 'Nowy adres'}
        naZamkniecie={zamknij}
      >
        <FormularzAdresu
          key={edycja?.tryb === 'zmiana' ? edycja.adres.id : 'nowy'}
          adres={edycja?.tryb === 'zmiana' ? edycja.adres : undefined}
          naAnulowanie={zamknij}
          naZapisanie={() => {
            ustawZapisano(true)
            zamknij()
          }}
        />
      </Okno>
    </>
  )
}
