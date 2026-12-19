'use client'

import { useEcommerce } from '@payloadcms/plugin-ecommerce/client/react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useForm } from 'react-hook-form'

import { naPierwszyBlad, useFokusPoRenderze, useWysylka, useZamontowano } from '@/components/sklep/wysylka'
import { parametrPowrotu } from '@/lib/sklep/powrot'
import { BladLogowania, useAuth } from '@/providers/Auth'

import { bladHaslaWPrzegladarce, WYMAGANIA_HASLA } from './hasla'
import { Komunikat, WZOR_EMAIL } from './Komunikat'
import { komunikatOgolny, odczytajBledy, zdanieLimitu } from './odpowiedz'
import { Pole, ZDANIE_O_WYMAGANYCH } from './Pole'

interface DaneRejestracji {
  name: string
  email: string
  password: string
  passwordConfirm: string
}

const POLA_SERWERA = ['name', 'email', 'password'] as const
const LOGOWANIE_PO_REJESTRACJI = 'Konto jest gotowe, ale nie udało się zalogować. Zaloguj się ręcznie.'

interface FormularzRejestracjiProps {
  powrot: string
}

export function FormularzRejestracji({ powrot }: FormularzRejestracjiProps) {
  const { login } = useAuth()
  const { onLogin } = useEcommerce()
  const router = useRouter()
  const zamontowano = useZamontowano()
  const [blad, ustawBlad] = useState<string | null>(null)
  const {
    formState: { errors, isSubmitting },
    getValues,
    handleSubmit,
    register,
    setError,
    setFocus,
  } = useForm<DaneRejestracji>({ shouldFocusError: false })
  const fokusNa = useFokusPoRenderze(setFocus)

  const wyslij = async (dane: DaneRejestracji) => {
    ustawBlad(null)
    const odpowiedz = await fetch('/api/users', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: dane.name.trim(), email: dane.email.trim(), password: dane.password }),
    }).catch(() => null)

    if (!odpowiedz?.ok) {
      // Zajęty adres: serwer zwraca ogólny komunikat na polu `email` (nie zdradza, że konto istnieje)
      // i pokazujemy go bez zmian. Błędy polityki haseł trafiają pod pole hasła.
      const bledy = await odczytajBledy(odpowiedz)
      let pierwsze = true
      for (const pole of POLA_SERWERA) {
        const tresc = bledy.pola[pole]
        if (!tresc) continue
        setError(pole, { message: tresc })
        if (pierwsze) fokusNa(pole)
        pierwsze = false
      }
      ustawBlad(komunikatOgolny(bledy, POLA_SERWERA, 'Nie udało się założyć konta. Spróbuj ponownie za chwilę.'))
      return
    }

    try {
      await login({ email: dane.email.trim(), password: dane.password })
    } catch (wyjatek) {
      // Konto powstało; przy limicie prób logowania mówimy, kiedy wolno spróbować.
      const limit =
        wyjatek instanceof BladLogowania && wyjatek.bledy.status === 429 ? wyjatek.bledy : null
      ustawBlad(
        limit
          ? `Konto jest gotowe. ${zdanieLimitu(limit.ponowZaS)} Zaloguj się wtedy ręcznie.`
          : LOGOWANIE_PO_REJESTRACJI,
      )
      return
    }
    await onLogin().catch(() => undefined)
    router.replace(powrot)
    router.refresh()
  }
  const wyslijFormularz = useWysylka(handleSubmit(wyslij, naPierwszyBlad(fokusNa)))

  return (
    <form className="formularz" method="post" onSubmit={wyslijFormularz} noValidate>
      <p className="formularz__podpowiedz">{ZDANIE_O_WYMAGANYCH}</p>
      <Komunikat blad={blad} />
      <Pole
        id="rejestracja-nazwa"
        etykieta="Imię i nazwisko"
        autoComplete="name"
        wymagane
        blad={errors.name?.message}
        rejestracja={register('name', {
          required: 'Podaj imię i nazwisko.',
          maxLength: { value: 120, message: 'Najwyżej 120 znaków.' },
        })}
      />
      <Pole
        id="rejestracja-email"
        etykieta="E-mail"
        type="email"
        autoComplete="email"
        inputMode="email"
        wymagane
        blad={errors.email?.message}
        rejestracja={register('email', {
          required: 'Podaj e-mail.',
          pattern: { value: WZOR_EMAIL, message: 'To nie wygląda na adres e-mail.' },
        })}
      />
      <div className="formularz__rzad">
        <Pole
          id="rejestracja-haslo"
          etykieta="Hasło"
          type="password"
          autoComplete="new-password"
          wymagane
          podpowiedz={WYMAGANIA_HASLA}
          blad={errors.password?.message}
          rejestracja={register('password', {
            required: 'Wymyśl hasło.',
            validate: (wartosc, wartosci) => bladHaslaWPrzegladarce(wartosc, wartosci.email) ?? true,
          })}
        />
        <Pole
          id="rejestracja-haslo-powtorz"
          etykieta="Powtórz hasło"
          type="password"
          autoComplete="new-password"
          wymagane
          blad={errors.passwordConfirm?.message}
          rejestracja={register('passwordConfirm', {
            required: 'Powtórz hasło.',
            validate: (wartosc) => wartosc === getValues('password') || 'Hasła się różnią.',
          })}
        />
      </div>
      <div className="formularz__akcje">
        <button
          className="przycisk przycisk-glowny"
          type="submit"
          disabled={!zamontowano}
          aria-disabled={isSubmitting || undefined}
        >
          {isSubmitting ? 'Zakładanie konta…' : 'Załóż konto'}
        </button>
      </div>
      <p className="formularz__podpowiedz">
        Masz już konto?{' '}
        <Link className="odnosnik odnosnik--dotyk" href={`/logowanie${parametrPowrotu(powrot)}`}>
          Zaloguj się
        </Link>
      </p>
    </form>
  )
}
