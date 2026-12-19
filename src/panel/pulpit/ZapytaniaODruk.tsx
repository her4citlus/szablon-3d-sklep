import Link from 'next/link'
import type { Payload } from 'payload'

/** Lista nowych zapytań w panelu (filtr po stanie w adresie listy Payload). */
export const ADRES_NOWYCH_ZAPYTAN = '/admin/collections/zapytania-o-druk?where[stan][equals]=nowe'

/** Liczba zapytań o druk czekających na odpowiedź; błąd bazy nie wywraca pulpitu (wtedy `null`). */
export async function policzNoweZapytania(payload: Payload): Promise<number | null> {
  try {
    const { totalDocs } = await payload.count({
      collection: 'zapytania-o-druk',
      where: { stan: { equals: 'nowe' } },
      overrideAccess: true,
    })
    return totalDocs
  } catch (blad) {
    payload.logger.error({ err: blad, msg: 'Pulpit: nie udało się policzyć zapytań o druk.' })
    return null
  }
}

/**
 * Punkt pulpitu „Nowe zapytania o druk: N”. Widoczny, gdy zapytania czekają albo formularz jest
 * włączony w ustawieniach (wtedy także z zerem — sprzedawca widzi, że funkcja działa).
 * Pulpit sprawdza rolę administratora przed wyrenderowaniem tego komponentu.
 */
export async function ZapytaniaODrukNaPulpicie({ payload }: { payload: Payload }) {
  const [liczba, ustawienia] = await Promise.all([
    policzNoweZapytania(payload),
    payload
      .findGlobal({ slug: 'ustawienia-sklepu', depth: 0, overrideAccess: true })
      .catch(() => null),
  ])
  const wlaczone = ustawienia?.drukZPliku?.przyjmuje === true
  if (liczba === null || (liczba === 0 && !wlaczone)) return null
  return (
    <section className="sklep-pulpit__sekcja" aria-labelledby="pulpit-zapytania-o-druk">
      <h2 id="pulpit-zapytania-o-druk">Druk z pliku klienta</h2>
      <p>
        <Link href={ADRES_NOWYCH_ZAPYTAN}>Nowe zapytania o druk: {liczba}</Link>
        {liczba === 0 ? ' — żadne nie czeka na wycenę.' : ' — czekają na wycenę.'}
      </p>
    </section>
  )
}
