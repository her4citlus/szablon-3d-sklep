import Link from 'next/link'
import type { Payload } from 'payload'

import { adresListyOpinii } from './adresy'

type Props = {
  payload: Payload
}

const opisLiczby = (n: number): string =>
  n === 1
    ? '1 opinia czeka'
    : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20)
      ? `${n} opinie czekają`
      : `${n} opinii czeka`

/**
 * Punkt pulpitu „Opinie do zatwierdzenia”. Pulpit wpuszcza tylko administratora, więc liczymy
 * z pominięciem kontroli dostępu. Gdy nic nie czeka, punkt się nie pokazuje.
 */
export async function OpinieDoZatwierdzenia({ payload }: Props) {
  const { totalDocs } = await payload.count({
    collection: 'opinie',
    where: { stan: { equals: 'czeka' } },
    overrideAccess: true,
  })
  if (totalDocs === 0) return null

  return (
    <section className="sklep-pulpit__sekcja" aria-labelledby="pulpit-opinie">
      <h2 id="pulpit-opinie">Opinie do zatwierdzenia</h2>
      <p className="sklep-pulpit__opis">
        {opisLiczby(totalDocs)} na Twoją decyzję. Na stronie produktu pokażą się dopiero po
        zatwierdzeniu.
      </p>
      <p>
        <Link href={adresListyOpinii('czeka')} className="sklep-opinie-pulpit__odnosnik">
          Przejrzyj opinie ({totalDocs})
        </Link>
      </p>
    </section>
  )
}
