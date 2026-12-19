import Link from 'next/link'

import { odmiana } from '@/lib/sklep/tekst'
import { formatujDate } from '@/panel/etykiety'
import { adresZamowienZeSprawami } from '@/panel/zamowienie/filtrSpraw'

import type { DanePulpitu } from './dane'

/** Lista zamówień online czekających na płatność, od najstarszych. */
function adresCzekajacychOnline(): string {
  const parametry = new URLSearchParams({
    'where[and][0][status][equals]': 'oczekuje-na-platnosc',
    'where[and][1][platnosc.dostawca][not_equals]': 'przelew',
    sort: 'createdAt',
  })
  return `/admin/collections/orders?${parametry.toString()}`
}

/**
 * Ostrzeżenia pulpitu o płatnościach, które nie poszły same: zamówienia online bez potwierdzenia
 * ponad 25 h (najczęściej zły sekret webhooka) i zamówienia z nierozstrzygniętą sprawą „płatność
 * do sprawdzenia” (schodzą stąd, gdy sprzedawca oznaczy sprawę jako rozstrzygniętą).
 */
export function OstrzezeniaPlatnosci({ dane }: { dane: DanePulpitu }) {
  const { czekaOnlineZaDlugo, platnosciDoSprawdzenia, platnosciDoSprawdzeniaLacznie } = dane
  if (czekaOnlineZaDlugo === 0 && platnosciDoSprawdzenia.length === 0) return null
  return (
    <section className="sklep-pulpit__sekcja" aria-labelledby="pulpit-platnosci-do-sprawdzenia">
      <h2 id="pulpit-platnosci-do-sprawdzenia">Płatności online do sprawdzenia</h2>
      {czekaOnlineZaDlugo > 0 && (
        <p className="sklep-pulpit__opis">
          {`${czekaOnlineZaDlugo} ${odmiana(
            czekaOnlineZaDlugo,
            'zamówienie opłacane online czeka',
            'zamówienia opłacane online czekają',
            'zamówień opłacanych online czeka',
          )} na płatność`}{' '}
          dłużej niż 25 godzin. Operator płatności powinien był już odpowiedzieć — sprawdź w jego
          panelu, czy klienci zapłacili, i czy sekret webhooka w pliku .env sklepu jest poprawny.{' '}
          <Link href={adresCzekajacychOnline()}>Pokaż te zamówienia</Link>
        </p>
      )}
      {platnosciDoSprawdzenia.length > 0 && (
        <ul className="sklep-do-ruchu">
          {platnosciDoSprawdzenia.map((p) => (
            <li key={p.id}>
              <div className="sklep-do-ruchu__opis">
                <Link href={`/admin/collections/orders/${p.id}`}>{p.numer}</Link>
                <span>
                  {p.powod}
                  {p.sprawy > 1 &&
                    ` i ${p.sprawy - 1} ${odmiana(p.sprawy - 1, 'inna sprawa', 'inne sprawy', 'innych spraw')}`}
                </span>
                {p.zgloszonoO && (
                  <span className="sklep-do-ruchu__data">
                    zgłoszono {formatujDate(p.zgloszonoO)}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {platnosciDoSprawdzeniaLacznie > platnosciDoSprawdzenia.length ? (
        <p className="sklep-pulpit__opis">
          Pokazano {platnosciDoSprawdzenia.length} z {platnosciDoSprawdzeniaLacznie}, od
          najstarszych. <Link href={adresZamowienZeSprawami()}>Pokaż wszystkie</Link>
        </p>
      ) : (
        platnosciDoSprawdzenia.length > 0 && (
          <p className="sklep-pulpit__opis">
            <Link href={adresZamowienZeSprawami()}>Pokaż na liście zamówień</Link>
          </p>
        )
      )}
    </section>
  )
}

/** Uwaga, gdy pulpit policzył tylko część zamówień (limit zapytań). */
export function UwagaObcietychDanych({ dane }: { dane: DanePulpitu }) {
  if (!dane.obcietoDane) return null
  return (
    <p className="sklep-pulpit__opis" role="note">
      Pokazano część danych: zamówień jest więcej, niż pulpit liczy naraz, więc przychód i kolejka
      druku mogą być niepełne. Pełne dane znajdziesz w eksporcie zamówień do pliku.
    </p>
  )
}
