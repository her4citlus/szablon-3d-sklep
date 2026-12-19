import { formatujDate } from '@/components/sklep/konto/formaty'
import type { OpinieProduktu as DaneOpinii } from '@/lib/opinie/typy'
import { MAKS_OCENA } from '@/lib/opinie/walidacja'
import { odmiana } from '@/lib/sklep/tekst'

import { Gwiazdki, formatujOcene } from './Gwiazdki'

import './opinie.css'

interface OpinieProduktuProps {
  opinie: DaneOpinii
}

/** Jedno zdanie o weryfikacji opinii (informacja wymagana przy publikowaniu opinii konsumentów). */
export const ZDANIE_O_WERYFIKACJI =
  'Opinie pochodzą wyłącznie od osób, które kupiły ten produkt w naszym sklepie: formularz opinii dostaje tylko kupujący, po wysłaniu jego zamówienia, a każdą opinię sprawdzamy przed publikacją.'

/**
 * Sekcja „Opinie kupujących” na stronie produktu: średnia, liczba i najnowsze widoczne opinie.
 * Bez widocznych opinii nie pokazuje nic. Treść, podpis i odpowiedź sklepu są wstawiane jako
 * zwykły tekst (React je escapuje); nowe wiersze zachowuje CSS (`white-space: pre-line`).
 */
export function OpinieProduktu({ opinie }: OpinieProduktuProps) {
  if (opinie.liczba === 0 || opinie.opinie.length === 0) return null
  const srednia = formatujOcene(opinie.srednia)
  const ileOpinii = `${opinie.liczba} ${odmiana(opinie.liczba, 'opinia', 'opinie', 'opinii')}`

  return (
    <section className="ramka sekcja opinie" id="opinie" aria-labelledby="opinie-tytul">
      <div className="sekcja__glowka">
        <h2 className="tytul-sekcji" id="opinie-tytul">
          Opinie kupujących
        </h2>
        <p className="opinie__podsumowanie">
          <span className="opinie__srednia" aria-hidden="true">
            {srednia}
          </span>
          <Gwiazdki ocena={opinie.srednia} opis={`Średnia ocena ${srednia} na ${MAKS_OCENA}`} />
          <span className="opinie__ile">{ileOpinii}</span>
        </p>
      </div>

      <ul className="opinie__lista">
        {opinie.opinie.map((opinia) => (
          <li className="opinia" key={opinia.id}>
            <div className="opinia__glowka">
              <Gwiazdki ocena={opinia.ocena} />
              <span className="opinia__podpis">{opinia.podpis}</span>
              <time className="opinia__data" dateTime={opinia.data}>
                {formatujDate(opinia.data)}
              </time>
            </div>
            <p className="opinia__tresc">{opinia.tresc}</p>
            {opinia.odpowiedz && (
              <div className="opinia__odpowiedz">
                <p className="opinia__odpowiedz-tytul">Odpowiedź sklepu</p>
                <p className="opinia__tresc">{opinia.odpowiedz}</p>
              </div>
            )}
          </li>
        ))}
      </ul>

      {opinie.liczba > opinie.opinie.length && (
        <p className="opinie__dopisek">
          {`Pokazujemy ${opinie.opinie.length} najnowszych z ${ileOpinii}.`}
        </p>
      )}
      <p className="opinie__dopisek">{ZDANIE_O_WERYFIKACJI}</p>
    </section>
  )
}
