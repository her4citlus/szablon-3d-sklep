'use client'

import { useState } from 'react'
import { useForm } from 'react-hook-form'

import { naPierwszyBlad, useFokusPoRenderze, useWysylka, useZamontowano } from '@/components/sklep/wysylka'
import type { User } from '@/payload-types'

import { bladHaslaWPrzegladarce, WYMAGANIA_HASLA } from './hasla'
import { Komunikat } from './Komunikat'
import { komunikatOgolny } from './odpowiedz'
import { Pole, ZDANIE_O_WYMAGANYCH } from './Pole'
import { zapiszKonto } from './zapiszKonto'

interface DaneHasla {
  obecneHaslo: string
  password: string
  passwordConfirm: string
}

interface FormularzHaslaProps {
  id: User['id']
  /** E-mail konta — nowe hasło nie może być takie samo jak on. */
  email: string
}

const POLA_SERWERA = ['obecneHaslo', 'password'] as const

/** Obecne hasło, nowe hasło z powtórzeniem. Polityka haseł: `./hasla.ts` i serwer. */
export function FormularzHasla({ id, email }: FormularzHaslaProps) {
  const zamontowano = useZamontowano()
  const [komunikat, ustawKomunikat] = useState<{ blad?: string; sukces?: string }>({})
  const {
    formState: { errors, isSubmitting },
    getValues,
    handleSubmit,
    register,
    reset,
    setError,
    setFocus,
  } = useForm<DaneHasla>({
    defaultValues: { obecneHaslo: '', password: '', passwordConfirm: '' },
    shouldFocusError: false,
  })
  const fokusNa = useFokusPoRenderze(setFocus)

  const wyslij = async (dane: DaneHasla) => {
    ustawKomunikat({})
    const wynik = await zapiszKonto(id, { password: dane.password, obecneHaslo: dane.obecneHaslo })
    if (!wynik.ok) {
      let pierwsze = true
      for (const pole of POLA_SERWERA) {
        const tresc = wynik.pola[pole]
        if (!tresc) continue
        setError(pole, { message: tresc })
        if (pierwsze) fokusNa(pole)
        pierwsze = false
      }
      const ogolny = komunikatOgolny(wynik, POLA_SERWERA, 'Nie udało się zmienić hasła. Spróbuj ponownie za chwilę.')
      if (ogolny) ustawKomunikat({ blad: ogolny })
      return
    }
    reset()
    ustawKomunikat({ sukces: 'Hasło zmienione. Przy następnym logowaniu użyj nowego.' })
  }
  const wyslijFormularz = useWysylka(handleSubmit(wyslij, naPierwszyBlad(fokusNa)))

  return (
    <form className="formularz" method="post" onSubmit={wyslijFormularz} noValidate>
      <p className="formularz__podpowiedz">{ZDANIE_O_WYMAGANYCH}</p>
      <Pole
        id="konto-haslo-obecne"
        etykieta="Obecne hasło"
        type="password"
        autoComplete="current-password"
        wymagane
        blad={errors.obecneHaslo?.message}
        rejestracja={register('obecneHaslo', { required: 'Podaj obecne hasło.' })}
      />
      <div className="formularz__rzad">
        <Pole
          id="konto-haslo"
          etykieta="Nowe hasło"
          type="password"
          autoComplete="new-password"
          wymagane
          podpowiedz={WYMAGANIA_HASLA}
          blad={errors.password?.message}
          rejestracja={register('password', {
            required: 'Wpisz nowe hasło.',
            validate: (wartosc) => bladHaslaWPrzegladarce(wartosc, email) ?? true,
          })}
        />
        <Pole
          id="konto-haslo-powtorz"
          etykieta="Powtórz nowe hasło"
          type="password"
          autoComplete="new-password"
          wymagane
          blad={errors.passwordConfirm?.message}
          rejestracja={register('passwordConfirm', {
            required: 'Powtórz nowe hasło.',
            validate: (wartosc) => wartosc === getValues('password') || 'Hasła się różnią.',
          })}
        />
      </div>
      <Komunikat blad={komunikat.blad} sukces={komunikat.sukces} />
      <div className="formularz__akcje">
        <button
          className="przycisk przycisk--tusz"
          type="submit"
          disabled={!zamontowano}
          aria-disabled={isSubmitting || undefined}
        >
          {isSubmitting ? 'Zmienianie…' : 'Zmień hasło'}
        </button>
      </div>
    </form>
  )
}
