'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useForm } from 'react-hook-form'

import { naPierwszyBlad, useFokusPoRenderze, useWysylka, useZamontowano } from '@/components/sklep/wysylka'

import { Komunikat, WZOR_EMAIL } from './Komunikat'
import { BRAK_POLACZENIA, odczytajBledy, zdanieLimitu } from './odpowiedz'
import { Pole } from './Pole'

interface DanePrzypomnienia {
  email: string
}

const WYSLANO =
  'Jeśli konto z tym adresem istnieje, wysłaliśmy na niego link do ustawienia nowego hasła. Link jest ważny przez godzinę. Sprawdź też folder ze spamem.'

/**
 * Prośba o link do nowego hasła: `POST /api/users/forgot-password`.
 *
 * Odpowiedź dla klienta nie może zdradzać, czy konto istnieje: serwer odpowiada tak samo
 * dla każdego adresu, a witryna pokazuje ten sam komunikat przy każdej odpowiedzi serwera.
 * Wyjątki to tylko sytuacje niezależne od adresu: limit prób (liczony na adres IP) i brak połączenia.
 */
export function FormularzPrzypomnienia() {
  const [blad, ustawBlad] = useState<string | null>(null)
  const [wyslano, ustawWyslano] = useState(false)
  const zamontowano = useZamontowano()
  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
    setFocus,
  } = useForm<DanePrzypomnienia>({ shouldFocusError: false })
  const fokusNa = useFokusPoRenderze(setFocus)

  const wyslij = async (dane: DanePrzypomnienia) => {
    ustawBlad(null)
    const odpowiedz = await fetch('/api/users/forgot-password', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: dane.email.trim() }),
    }).catch(() => null)

    if (!odpowiedz) {
      ustawBlad(BRAK_POLACZENIA)
      return
    }
    if (odpowiedz.status === 429) {
      ustawBlad(zdanieLimitu((await odczytajBledy(odpowiedz)).ponowZaS))
      return
    }
    // Każda inna odpowiedź (także błąd wysyłki e-maila, który zdarza się tylko dla istniejącego
    // konta) daje ten sam komunikat — inaczej formularz zdradzałby, które adresy mają konto.
    ustawWyslano(true)
  }
  const wyslijFormularz = useWysylka(handleSubmit(wyslij, naPierwszyBlad(fokusNa)))

  return (
    <div className="formularz">
      <Komunikat blad={blad} sukces={wyslano ? WYSLANO : null} />
      {wyslano ? (
        <p>
          <Link className="odnosnik odnosnik--dotyk" href="/logowanie">
            Wróć do logowania
          </Link>
        </p>
      ) : (
        <form className="formularz" method="post" onSubmit={wyslijFormularz} noValidate>
          <Pole
            id="przypomnienie-email"
            etykieta="E-mail konta"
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
          <div className="formularz__akcje">
            <button
              className="przycisk przycisk-glowny"
              type="submit"
              disabled={!zamontowano}
              aria-disabled={isSubmitting || undefined}
            >
              {isSubmitting ? 'Wysyłanie…' : 'Wyślij link'}
            </button>
            <Link className="odnosnik odnosnik--dotyk" href="/logowanie">
              Wróć do logowania
            </Link>
          </div>
        </form>
      )}
    </div>
  )
}
