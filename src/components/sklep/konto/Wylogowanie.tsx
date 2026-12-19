'use client'

import { useEcommerce } from '@payloadcms/plugin-ecommerce/client/react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent } from 'react'

import { useZamontowano } from '@/components/sklep/wysylka'
import { zapomnijOstatnieZamowienie } from '@/components/sklep/zamowienie/ostatnieZamowienie'
import { useAuth } from '@/providers/Auth'

import { Komunikat } from './Komunikat'

type Stan = 'pytanie' | 'trwa' | 'wylogowano' | 'bez-sesji' | 'blad'

const TEKSTY: Record<Exclude<Stan, 'pytanie' | 'trwa'>, string> = {
  wylogowano: 'Wylogowaliśmy Cię. Rzeczy z koszyka czekają na koncie do następnego logowania.',
  'bez-sesji': 'Nie jesteś zalogowany na tym urządzeniu.',
  blad: 'Nie udało się wylogować. Nadal jesteś zalogowany. Sprawdź połączenie i spróbuj jeszcze raz.',
}

/** Sprawdza, czy sesja nadal istnieje. Gdy nie da się tego ustalić, zakładamy, że istnieje. */
async function czySesjaIstnieje(): Promise<boolean> {
  try {
    const odpowiedz = await fetch('/api/users/me', { credentials: 'include', cache: 'no-store' })
    if (!odpowiedz.ok) return true
    const dane: unknown = await odpowiedz.json()
    return typeof dane === 'object' && dane !== null && 'user' in dane && dane.user !== null
  } catch {
    return true
  }
}

interface WylogowanieProps {
  /** Czy serwer widział sesję przy wyświetleniu strony. Bez sesji od razu „Nie jesteś zalogowany”. */
  zalogowany: boolean
}

/**
 * Wylogowanie dopiero po kliknięciu przycisku (`POST /api/users/logout` przez `useAuth().logout`).
 * Samo wejście na adres (GET, np. z obrazka albo odnośnika na cudzej stronie) niczego nie zmienia.
 * Przy awarii nie twierdzimy, że klient jest wylogowany — sprawdzamy sesję i pozwalamy ponowić.
 */
export function Wylogowanie({ zalogowany }: WylogowanieProps) {
  const { logout } = useAuth()
  const { onLogout } = useEcommerce()
  const router = useRouter()
  const zamontowano = useZamontowano()
  const [stan, ustawStan] = useState<Stan>(zalogowany ? 'pytanie' : 'bez-sesji')
  const obszarKomunikatu = useRef<HTMLParagraphElement>(null)
  /** Fokus na komunikat tylko po kliknięciu „Wyloguj”, a nie przy wejściu na stronę bez sesji. */
  const poKliknieciu = useRef(false)
  const zakonczone = stan === 'wylogowano' || stan === 'bez-sesji'

  useEffect(() => {
    // Formularz z przyciskiem znika po wylogowaniu — fokus przechodzi na komunikat, nie na <body>.
    if (!zakonczone || !poKliknieciu.current) return
    poKliknieciu.current = false
    obszarKomunikatu.current?.focus()
  }, [zakonczone])

  const wyloguj = async (zdarzenie: FormEvent<HTMLFormElement>) => {
    zdarzenie.preventDefault()
    if (stan === 'trwa') return
    poKliknieciu.current = true
    ustawStan('trwa')
    let nowyStan: Stan
    try {
      await logout()
      nowyStan = 'wylogowano'
    } catch {
      // Błąd to albo brak sesji (nie ma kogo wylogować), albo awaria — wtedy sesja nadal działa.
      nowyStan = (await czySesjaIstnieje()) ? 'blad' : 'bez-sesji'
    }
    if (nowyStan !== 'blad') {
      // Skrót do ostatniego zamówienia (adres z tokenem) nie może zostać dla następnej osoby.
      zapomnijOstatnieZamowienie()
      onLogout()
      router.refresh()
    }
    ustawStan(nowyStan)
  }

  const pytamy = stan === 'pytanie' || stan === 'trwa' || stan === 'blad'

  return (
    <div className="formularz">
      <Komunikat
        blad={stan === 'blad' ? TEKSTY.blad : null}
        sukces={zakonczone ? TEKSTY[stan] : null}
        refPotwierdzenia={obszarKomunikatu}
      />
      {pytamy && (
        <form className="formularz" method="post" onSubmit={wyloguj}>
          {stan !== 'blad' && <p>Wylogujesz się z konta na tym urządzeniu.</p>}
          <div className="formularz__akcje">
            <button
              className="przycisk przycisk--tusz"
              type="submit"
              disabled={!zamontowano}
              aria-disabled={stan === 'trwa' || undefined}
            >
              {stan === 'trwa' ? 'Wylogowywanie…' : stan === 'blad' ? 'Wyloguj jeszcze raz' : 'Wyloguj'}
            </button>
            {stan !== 'blad' && (
              <Link className="odnosnik odnosnik--dotyk" href="/konto">
                Wróć do konta
              </Link>
            )}
          </div>
        </form>
      )}
      {zakonczone && (
        <div className="formularz__akcje">
          <Link className="przycisk przycisk--tusz" href="/sklep">
            Wróć do sklepu
          </Link>
          <Link className="odnosnik odnosnik--dotyk" href="/logowanie">
            {stan === 'wylogowano' ? 'Zaloguj się ponownie' : 'Zaloguj się'}
          </Link>
        </div>
      )}
    </div>
  )
}
