'use client'

import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { useForm, useWatch } from 'react-hook-form'

import { naPierwszyBlad, useFokusPoRenderze, useWysylka, useZamontowano } from '@/components/sklep/wysylka'
import type { User } from '@/payload-types'
import { useAuth } from '@/providers/Auth'

import { innyEmail, Komunikat, WZOR_EMAIL } from './Komunikat'
import { komunikatOgolny } from './odpowiedz'
import { Pole, ZDANIE_O_WYMAGANYCH } from './Pole'
import { zapiszKonto, type ZmianyKonta } from './zapiszKonto'

interface DaneKonta {
  name: string
  email: string
  obecneHaslo: string
}

interface FormularzDanychProps {
  id: User['id']
  nazwa: string
  email: string
}

const POLA_SERWERA = ['name', 'email', 'obecneHaslo'] as const

/**
 * Imię i nazwisko oraz e-mail konta. Pole „Obecne hasło” pojawia się dopiero, gdy e-mail
 * faktycznie się zmienia — zmiana samej nazwy hasła nie wymaga.
 */
export function FormularzDanych({ id, nazwa, email }: FormularzDanychProps) {
  const { setUser } = useAuth()
  const router = useRouter()
  const zamontowano = useZamontowano()
  const [komunikat, ustawKomunikat] = useState<{ blad?: string; sukces?: string }>({})
  const [zapisanyEmail, ustawZapisanyEmail] = useState(email)
  const {
    control,
    formState: { errors, isSubmitting, isDirty },
    handleSubmit,
    register,
    reset,
    setError,
    setFocus,
  } = useForm<DaneKonta>({
    defaultValues: { name: nazwa, email, obecneHaslo: '' },
    shouldFocusError: false,
  })
  const fokusNa = useFokusPoRenderze(setFocus)
  const wpisanyEmail = useWatch({ control, name: 'email' }) ?? ''
  const zmianaEmaila = innyEmail(wpisanyEmail, zapisanyEmail)

  const wyslij = async (dane: DaneKonta) => {
    ustawKomunikat({})
    const zmiany: ZmianyKonta = { name: dane.name.trim() }
    if (innyEmail(dane.email, zapisanyEmail)) {
      zmiany.email = dane.email.trim()
      zmiany.obecneHaslo = dane.obecneHaslo
    }
    const wynik = await zapiszKonto(id, zmiany)
    if (!wynik.ok) {
      let pierwsze = true
      for (const pole of POLA_SERWERA) {
        const tresc = wynik.pola[pole]
        if (!tresc) continue
        setError(pole, { message: tresc })
        if (pierwsze) fokusNa(pole)
        pierwsze = false
      }
      const ogolny = komunikatOgolny(wynik, POLA_SERWERA, 'Nie udało się zapisać zmian. Spróbuj ponownie za chwilę.')
      if (ogolny) ustawKomunikat({ blad: ogolny })
      return
    }
    setUser(wynik.klient)
    ustawZapisanyEmail(wynik.klient.email)
    reset({ name: wynik.klient.name ?? '', email: wynik.klient.email, obecneHaslo: '' })
    ustawKomunikat({ sukces: 'Zapisaliśmy zmiany.' })
    router.refresh()
  }
  const wyslijFormularz = useWysylka(handleSubmit(wyslij, naPierwszyBlad(fokusNa)))

  /** Bez zmian nie ma czego zapisywać: przycisk ma `aria-disabled`, więc wysłanie ignorujemy tutaj. */
  const naWyslanie = (zdarzenie: FormEvent<HTMLFormElement>) => {
    if (!isDirty) {
      zdarzenie.preventDefault()
      return
    }
    void wyslijFormularz(zdarzenie)
  }

  return (
    <form className="formularz" method="post" onSubmit={naWyslanie} noValidate>
      <p className="formularz__podpowiedz">{ZDANIE_O_WYMAGANYCH}</p>
      <Pole
        id="konto-nazwa"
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
        id="konto-email"
        etykieta="E-mail"
        type="email"
        autoComplete="email"
        inputMode="email"
        wymagane
        podpowiedz="Na ten adres wysyłamy potwierdzenia zamówień. Służy też do logowania."
        blad={errors.email?.message}
        rejestracja={register('email', {
          required: 'Podaj e-mail.',
          pattern: { value: WZOR_EMAIL, message: 'To nie wygląda na adres e-mail.' },
        })}
      />
      {zmianaEmaila && (
        <Pole
          id="konto-email-haslo"
          etykieta="Obecne hasło"
          type="password"
          autoComplete="current-password"
          wymagane
          podpowiedz="Potwierdź zmianę adresu e-mail obecnym hasłem."
          blad={errors.obecneHaslo?.message}
          rejestracja={register('obecneHaslo', {
            // Pole jest w drzewie tylko przy zmianie e-maila, ale wartość zostaje w formularzu — stąd warunek.
            validate: (wartosc, wartosci) =>
              !innyEmail(wartosci.email, zapisanyEmail) || Boolean(wartosc) || 'Podaj obecne hasło.',
          })}
        />
      )}
      <Komunikat blad={komunikat.blad} sukces={komunikat.sukces} />
      <div className="formularz__akcje">
        <button
          className="przycisk przycisk--tusz"
          type="submit"
          disabled={!zamontowano}
          aria-disabled={isSubmitting || !isDirty || undefined}
        >
          {isSubmitting ? 'Zapisywanie…' : 'Zapisz zmiany'}
        </button>
      </div>
    </form>
  )
}
