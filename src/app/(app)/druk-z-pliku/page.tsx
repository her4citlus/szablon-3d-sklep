import type { Metadata } from 'next'
import Link from 'next/link'

import { FormularzDruku } from '@/components/sklep/drukZPliku/FormularzDruku'
import { Poczta } from '@/components/sklep/uklad/Poczta'
import { pobierzUstawienia } from '@/lib/sklep'
import { adresPoczty } from '@/lib/sklep/sprzedawca'
import { bezSierotek } from '@/lib/sklep/tekst'
import { pobierzDaneDrukuZPliku } from '@/lib/drukZPliku/dane'
import { DNI_PRZECHOWANIA_BEZ_ODPOWIEDZI, MAKS_PLIK_BAJTY, megabajty } from '@/lib/drukZPliku/stale'

export const metadata: Metadata = {
  title: 'Druk z Twojego pliku',
  description: 'Wyślij plik STL lub 3MF, wybierz kolor i liczbę sztuk — odpowiemy z ceną i terminem.',
}

/** Gdy sprzedawca nie przyjmuje zapytań przez formularz: dotychczasowa informacja („napisz e-mail”). */
function BezFormularza({ email }: { email: string | null }) {
  const adres = email ? adresPoczty(email) : null
  return (
    <div className="tresc">
      <p>
        {bezSierotek(
          'Wyślij plik STL lub 3MF e-mailem i napisz, w jakim kolorze i materiale ma być wydruk. Odpowiemy z ceną i terminem.',
        )}
      </p>
      {adres && email ? (
        <p>
          <a className="przycisk przycisk-glowny" href={`${adres}?subject=${encodeURIComponent('Wydruk z własnego pliku')}`}>
            Napisz w sprawie wydruku
          </a>{' '}
          <Poczta email={email} />
        </p>
      ) : (
        <p>
          <Link href="/kontakt">Dane kontaktowe</Link>
        </p>
      )}
    </div>
  )
}

export default async function DrukZPliku() {
  const [{ przyjmuje, kolory }, ustawienia] = await Promise.all([
    pobierzDaneDrukuZPliku(),
    pobierzUstawienia(),
  ])

  return (
    <div className="ramka strona">
      <div className="dwudzial">
        <header className="strona__glowka">
          <h1 className="strona__tytul">Druk z Twojego pliku</h1>
          <p className="strona__wstep">
            {bezSierotek(
              przyjmuje
                ? `Dodaj plik STL lub 3MF (do ${megabajty(MAKS_PLIK_BAJTY)}), wybierz kolor i liczbę sztuk. Sprawdzimy model i odpiszemy e-mailem z ceną i terminem — płacisz dopiero po akceptacji wyceny.`
                : 'Drukujemy też z Twoich plików. Napisz do nas, a odpowiemy z ceną i terminem.',
            )}
          </p>
          {przyjmuje && (
            <p className="dwudzial__opis">
              {bezSierotek(
                `Plik widzi tylko obsługa sklepu. Usuwamy go razem z zapytaniem po zakończeniu sprawy, najpóźniej po ${DNI_PRZECHOWANIA_BEZ_ODPOWIEDZI} dniach.`,
              )}
            </p>
          )}
        </header>

        <div>{przyjmuje ? <FormularzDruku kolory={kolory} /> : <BezFormularza email={ustawienia.email} />}</div>
      </div>
    </div>
  )
}
