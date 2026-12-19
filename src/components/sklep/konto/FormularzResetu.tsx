'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useForm } from 'react-hook-form'

import {
  naPierwszyBlad,
  useFokusPoRenderze,
  useWysylka,
  useZamontowano,
} from '@/components/sklep/wysylka'

import { bladHaslaWPrzegladarce, WYMAGANIA_HASLA } from './hasla'
import { Komunikat } from './Komunikat'
import { odczytajBledy, zdanieLimitu } from './odpowiedz'
import { Pole, ZDANIE_O_WYMAGANYCH } from './Pole'

interface DaneResetu {
  password: string
  passwordConfirm: string
}

interface FormularzResetuProps {
  /** Jednorazowy token z linku w wiadomości e-mail. */
  token: string
}

/** Dokąd trafia klient po ustawieniu hasła (Payload od razu go loguje). */
const PO_ZMIANIE = '/konto'

/**
 * Nowe hasło z linku w wiadomości e-mail. Wysyła token i hasło do REST API Payload;
 * po udanej zmianie przeładowuje stronę, żeby cała witryna zobaczyła zalogowanego klienta.
 */
export function FormularzResetu({ token }: FormularzResetuProps) {
  const [blad, ustawBlad] = useState<string | null>(null)
  const zamontowano = useZamontowano()
  const {
    formState: { errors, isSubmitting },
    getValues,
    handleSubmit,
    register,
    setError,
    setFocus,
  } = useForm<DaneResetu>({
    defaultValues: { password: '', passwordConfirm: '' },
    shouldFocusError: false,
  })
  const fokusNa = useFokusPoRenderze(setFocus)

  const wyslij = async (dane: DaneResetu) => {
    ustawBlad(null)
    const odpowiedz = await fetch('/api/users/reset-password', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, password: dane.password }),
    }).catch(() => null)

    if (!odpowiedz?.ok) {
      const bledy = await odczytajBledy(odpowiedz)
      if (bledy.status === 0) {
        ustawBlad(bledy.komunikat)
      } else if (bledy.status === 429) {
        ustawBlad(zdanieLimitu(bledy.ponowZaS))
      } else if (bledy.pola.password) {
        // Polityka haseł serwera (np. hasło z listy popularnych) — komunikat pod polem hasła.
        setError('password', { message: bledy.pola.password })
        fokusNa('password')
      } else {
        ustawBlad('Ten link jest nieważny albo wygasł. Poproś o nowy.')
      }
      return
    }
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- celowe pełne przeładowanie: dostawca sesji czyta klienta tylko przy starcie strony.
    window.location.assign(PO_ZMIANIE)
  }
  const wyslijFormularz = useWysylka(handleSubmit(wyslij, naPierwszyBlad(fokusNa)))

  return (
    <form className="formularz" method="post" onSubmit={wyslijFormularz} noValidate>
      <p className="formularz__podpowiedz">{ZDANIE_O_WYMAGANYCH}</p>
      <Komunikat blad={blad} />
      <Pole
        id="reset-haslo"
        etykieta="Nowe hasło"
        wymagane
        type="password"
        autoComplete="new-password"
        podpowiedz={WYMAGANIA_HASLA}
        blad={errors.password?.message}
        rejestracja={register('password', {
          required: 'Wpisz nowe hasło.',
          // Adresu e-mail konta strona nie zna (jest tylko token) — ten warunek sprawdzi serwer.
          validate: (wartosc) => bladHaslaWPrzegladarce(wartosc) ?? true,
        })}
      />
      <Pole
        id="reset-haslo-powtorz"
        etykieta="Powtórz nowe hasło"
        wymagane
        type="password"
        autoComplete="new-password"
        blad={errors.passwordConfirm?.message}
        rejestracja={register('passwordConfirm', {
          required: 'Powtórz nowe hasło.',
          validate: (wartosc) => wartosc === getValues('password') || 'Hasła się różnią.',
        })}
      />
      <div className="formularz__akcje">
        <button
          className="przycisk przycisk-glowny"
          type="submit"
          disabled={!zamontowano}
          aria-disabled={isSubmitting || undefined}
        >
          {isSubmitting ? 'Zapisywanie…' : 'Ustaw nowe hasło'}
        </button>
        <Link className="odnosnik odnosnik--dotyk" href="/zapomnialem-hasla">
          Poproś o nowy link
        </Link>
      </div>
    </form>
  )
}
