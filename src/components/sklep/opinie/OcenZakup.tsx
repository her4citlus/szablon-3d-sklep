import { pobierzOceneZamowienia } from '@/lib/opinie'
import { KOTWICA_OCENY } from '@/lib/opinie/poczta'
import type { PozycjaDoOceny } from '@/lib/opinie/typy'

import { FormularzOpinii } from './FormularzOpinii'
import { Gwiazdki } from './Gwiazdki'

import './opinie.css'

interface OcenZakupProps {
  id: string
  /** Parametr `token` z adresu strony zamówienia (tablica przy powtórzeniu = brak dostępu). */
  token?: string | string[] | null
}

const STAN_WYSTAWIONEJ: Record<NonNullable<PozycjaDoOceny['opinia']>['stan'], string> = {
  czeka: 'Dziękujemy za opinię. Pokaże się na stronie produktu po zatwierdzeniu przez sklep.',
  widoczna: 'Dziękujemy za opinię. Jest widoczna na stronie produktu.',
  ukryta: 'Dziękujemy za opinię.',
}

/**
 * Sekcja „Oceń zakup” na stronie zamówienia: formularz opinii dla każdego produktu wysłanego
 * zamówienia. Pokazuje się tylko kupującemu (token z adresu albo zalogowany właściciel) i tylko
 * po wysyłce — tak samo sprawdza endpoint, który zapisuje opinię.
 */
export async function OcenZakup({ id, token }: OcenZakupProps) {
  const ocena = await pobierzOceneZamowienia(id, token)
  if (!ocena || ocena.pozycje.length === 0) return null
  const tokenTekst = typeof token === 'string' ? token : null

  return (
    <section className="ocen-zakup" id={KOTWICA_OCENY} aria-labelledby="ocen-zakup-tytul">
      <h2 className="konto__podtytul" id="ocen-zakup-tytul">
        Oceń zakup
      </h2>
      <p className="ocen-zakup__wstep">
        Twoja opinia pomoże innym klientom. Pokażemy ją na stronie produktu z podpisem, który
        wybierzesz, po sprawdzeniu przez sklep. Adresu e-mail ani numeru zamówienia nie pokazujemy.
      </p>
      <ul className="ocen-zakup__lista">
        {ocena.pozycje.map((pozycja) => (
          <li className="ocen-zakup__pozycja" key={String(pozycja.produktId)}>
            {pozycja.opinia ? (
              <>
                <p className="rzeczy__nazwa">{pozycja.nazwa}</p>
                <p className="ocen-zakup__wystawiona">
                  <Gwiazdki ocena={pozycja.opinia.ocena} />
                  <span>{STAN_WYSTAWIONEJ[pozycja.opinia.stan]}</span>
                </p>
              </>
            ) : (
              <FormularzOpinii
                zamowienieId={ocena.zamowienieId}
                produktId={pozycja.produktId}
                nazwa={pozycja.nazwa}
                token={tokenTekst}
                podpisDomyslny={ocena.podpisDomyslny}
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
