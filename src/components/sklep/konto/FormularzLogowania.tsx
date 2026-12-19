'use client'

import { useEcommerce } from '@payloadcms/plugin-ecommerce/client/react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useForm } from 'react-hook-form'

import { naPierwszyBlad, useFokusPoRenderze, useWysylka, useZamontowano } from '@/components/sklep/wysylka'
import { parametrPowrotu } from '@/lib/sklep/powrot'
import { BladLogowania, useAuth } from '@/providers/Auth'

import { Komunikat, WZOR_EMAIL } from './Komunikat'
import { BRAK_POLACZENIA, zdanieLogowania } from './odpowiedz'
import { Pole, ZDANIE_O_WYMAGANYCH } from './Pole'

interface DaneLogowania {
  email: string
  password: string
}

interface FormularzLogowaniaProps {
  /** Bezpieczna ścieżka powrotu (już sprawdzona przez `bezpiecznyPowrot`). */
  powrot: string
}

export function FormularzLogowania({ powrot }: FormularzLogowaniaProps) {
  const { login } = useAuth()
  const { onLogin } = useEcommerce()
  const router = useRouter()
  const zamontowano = useZamontowano()
  const [blad, ustawBlad] = useState<string | null>(null)
  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
    setFocus,
  } = useForm<DaneLogowania>({ shouldFocusError: false })
  const fokusNa = useFokusPoRenderze(setFocus)

  const wyslij = async (dane: DaneLogowania) => {
    ustawBlad(null)
    try {
      await login(dane)
    } catch (wyjatek) {
      // Limit prób i awaria serwera to nie złe hasło — klient nie powinien go zmieniać.
      ustawBlad(wyjatek instanceof BladLogowania ? zdanieLogowania(wyjatek.bledy) : BRAK_POLACZENIA)
      return
    }
    // Wtyczka sklepu trzyma własną kopię klienta (koszyk, adresy) — po zalogowaniu trzeba ją odświeżyć.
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
        id="logowanie-email"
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
      <Pole
        id="logowanie-haslo"
        etykieta="Hasło"
        type="password"
        autoComplete="current-password"
        wymagane
        blad={errors.password?.message}
        rejestracja={register('password', { required: 'Podaj hasło.' })}
      />
      <div className="formularz__akcje">
        <button
          className="przycisk przycisk-glowny"
          type="submit"
          disabled={!zamontowano}
          aria-disabled={isSubmitting || undefined}
        >
          {isSubmitting ? 'Logowanie…' : 'Zaloguj się'}
        </button>
        <Link className="odnosnik odnosnik--dotyk" href="/zapomnialem-hasla">
          Nie pamiętasz hasła?
        </Link>
      </div>
      <p className="formularz__podpowiedz">
        Nie masz konta?{' '}
        <Link className="odnosnik odnosnik--dotyk" href={`/rejestracja${parametrPowrotu(powrot)}`}>
          Załóż konto
        </Link>
      </p>
    </form>
  )
}
