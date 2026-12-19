'use client'

import { useAddresses } from '@payloadcms/plugin-ecommerce/client/react'
import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'

import { Ikona } from '@/components/sklep/Ikona'
import { naPierwszyBlad, useFokusPoRenderze, useWysylka, useZamontowano } from '@/components/sklep/wysylka'
import { normalizujKodPocztowy } from '@/lib/sklep/zamowienie'
import type { Address } from '@/payload-types'

import { Komunikat } from './Komunikat'
import { DOMYSLNY_KRAJ, KRAJE } from './kraje'
import { Pole, ZDANIE_O_WYMAGANYCH } from './Pole'

export interface DaneAdresu {
  firstName: string
  lastName: string
  company: string
  addressLine1: string
  addressLine2: string
  postalCode: string
  city: string
  country: string
  phone: string
}

interface FormularzAdresuProps {
  /** Adres do edycji; bez niego formularz dodaje nowy. */
  adres?: Address
  naZapisanie: () => void
  naAnulowanie: () => void
}

const KRAJ_PL = 'PL'
const KOD_PL = /^\d{2}-\d{3}$/
const TELEFON = /^\+?[\d\s-]{7,20}$/
const WYMAGANE = (co: string) => ({
  required: `Podaj ${co}.`,
  maxLength: { value: 120, message: 'Najwyżej 120 znaków.' },
})

function wartosciPoczatkowe(adres?: Address): DaneAdresu {
  return {
    firstName: adres?.firstName ?? '',
    lastName: adres?.lastName ?? '',
    company: adres?.company ?? '',
    addressLine1: adres?.addressLine1 ?? '',
    addressLine2: adres?.addressLine2 ?? '',
    postalCode: adres?.postalCode ?? '',
    city: adres?.city ?? '',
    country: adres?.country ?? DOMYSLNY_KRAJ,
    phone: adres?.phone ?? '',
  }
}

/** Kod pocztowy w Polsce: pięć cyfr bez myślnika (klawiatura telefonu) dostaje myślnik. */
const kodDlaKraju = (kod: string, kraj: string): string =>
  kraj === KRAJ_PL ? normalizujKodPocztowy(kod) : kod.trim()

function przytnij(dane: DaneAdresu): DaneAdresu {
  const przyciete = Object.fromEntries(
    Object.entries(dane).map(([klucz, wartosc]) => [klucz, String(wartosc).trim()]),
  ) as unknown as DaneAdresu
  return { ...przyciete, postalCode: kodDlaKraju(przyciete.postalCode, przyciete.country) }
}

export function FormularzAdresu({ adres, naZapisanie, naAnulowanie }: FormularzAdresuProps) {
  const { createAddress, updateAddress } = useAddresses()
  const zamontowano = useZamontowano()
  const [blad, ustawBlad] = useState<string | null>(null)
  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
    setFocus,
  } = useForm<DaneAdresu>({ defaultValues: wartosciPoczatkowe(adres), shouldFocusError: false })
  const fokusNa = useFokusPoRenderze(setFocus)

  const wyslij = async (dane: DaneAdresu) => {
    ustawBlad(null)
    try {
      if (adres) await updateAddress(adres.id, przytnij(dane))
      else await createAddress(przytnij(dane))
      naZapisanie()
    } catch {
      ustawBlad('Nie udało się zapisać adresu. Spróbuj ponownie za chwilę.')
    }
  }
  const wyslijFormularz = useWysylka(handleSubmit(wyslij, naPierwszyBlad(fokusNa)))

  return (
    <form className="formularz" method="post" onSubmit={wyslijFormularz} noValidate>
      <p className="formularz__podpowiedz">{ZDANIE_O_WYMAGANYCH}</p>
      <Komunikat blad={blad} />
      <div className="formularz__rzad">
        <Pole id="adres-imie" etykieta="Imię" autoComplete="given-name" wymagane blad={errors.firstName?.message} rejestracja={register('firstName', WYMAGANE('imię'))} />
        <Pole id="adres-nazwisko" etykieta="Nazwisko" autoComplete="family-name" wymagane blad={errors.lastName?.message} rejestracja={register('lastName', WYMAGANE('nazwisko'))} />
      </div>
      <Pole id="adres-firma" etykieta="Firma" opcjonalne autoComplete="organization" blad={errors.company?.message} rejestracja={register('company', { maxLength: { value: 120, message: 'Najwyżej 120 znaków.' } })} />
      {/* `address-line1`, nie `street-address`: druga linia adresu ma osobne pole niżej. */}
      <Pole id="adres-ulica" etykieta="Ulica i numer" autoComplete="address-line1" wymagane blad={errors.addressLine1?.message} rejestracja={register('addressLine1', WYMAGANE('ulicę i numer'))} />
      <Pole id="adres-ulica-2" etykieta="Dalsza część adresu" opcjonalne autoComplete="address-line2" podpowiedz="Numer lokalu, piętro, klatka." blad={errors.addressLine2?.message} rejestracja={register('addressLine2', { maxLength: { value: 120, message: 'Najwyżej 120 znaków.' } })} />
      <div className="formularz__rzad formularz__rzad--kod">
        <Pole
          id="adres-kod"
          etykieta="Kod pocztowy"
          autoComplete="postal-code"
          wymagane
          blad={errors.postalCode?.message}
          rejestracja={register('postalCode', {
            required: 'Podaj kod pocztowy.',
            validate: (kod, wszystko) =>
              wszystko.country !== KRAJ_PL ||
              KOD_PL.test(kodDlaKraju(kod, wszystko.country)) ||
              'Kod w formacie 00-000.',
          })}
        />
        <Pole id="adres-miejscowosc" etykieta="Miejscowość" autoComplete="address-level2" wymagane blad={errors.city?.message} rejestracja={register('city', WYMAGANE('miejscowość'))} />
      </div>
      <div className="formularz__pole">
        <label className="formularz__etykieta" htmlFor="adres-kraj">
          Kraj
        </label>
        <div className="pole-wybor">
          <select className="pole-tekst" id="adres-kraj" autoComplete="country" aria-required="true" aria-describedby="adres-kraj-opis" {...register('country', { required: true })}>
            {KRAJE.map((kraj) => (
              <option key={kraj.kod} value={kraj.kod}>
                {kraj.nazwa}
              </option>
            ))}
          </select>
          <Ikona znak={ChevronDown} />
        </div>
        <p className="formularz__podpowiedz" id="adres-kraj-opis">
          Zamówienia wysyłamy tylko na adresy w Polsce.
        </p>
      </div>
      <Pole
        id="adres-telefon"
        etykieta="Telefon"
        type="tel"
        autoComplete="tel"
        wymagane
        podpowiedz="Kurier zadzwoni, jeśli nie zastanie Cię pod adresem."
        blad={errors.phone?.message}
        rejestracja={register('phone', {
          required: 'Podaj numer telefonu.',
          pattern: { value: TELEFON, message: 'Wpisz sam numer, np. 600 123 456.' },
        })}
      />
      <div className="formularz__akcje">
        <button
          className="przycisk przycisk-glowny"
          type="submit"
          disabled={!zamontowano}
          aria-disabled={isSubmitting || undefined}
        >
          {isSubmitting ? 'Zapisywanie…' : 'Zapisz adres'}
        </button>
        <button className="przycisk przycisk--kafel" type="button" onClick={naAnulowanie}>
          Anuluj
        </button>
      </div>
    </form>
  )
}
