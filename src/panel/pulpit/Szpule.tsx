import Link from 'next/link'
import type { Payload } from 'payload'

import {
  zestawienieSzpul,
  type KolorZeStanem,
  type StanKoloru,
  type WierszSzpul,
} from '@/lib/szpule/logika'

import type { FilamentKoloru } from './dane'

type Props = {
  payload: Payload
  /** Szacunek zapotrzebowania z kolejki druku (`DanePulpitu.filament`). */
  filament: FilamentKoloru[]
}

const ETYKIETA_STANU: Record<StanKoloru, string> = {
  brak: 'Brak',
  'nie-wystarczy': 'Nie wystarczy',
  'konczy-sie': 'Kończy się',
  ok: 'Wystarczy',
}

const gramy = (g: number): string => `${Math.round(g).toLocaleString('pl-PL')} g`

/**
 * Kolory z wpisanym stanem szpul. Odczyt z pominięciem uprawnień (pola stanu widzi tylko
 * administrator) — komponent renderuje wyłącznie `Pulpit`, który sprawdził rolę.
 */
async function koloryZeStanem(payload: Payload): Promise<KolorZeStanem[]> {
  const wynik = await payload.find({
    collection: 'variantOptions',
    where: { zostaloG: { exists: true } },
    depth: 0,
    limit: 0,
    pagination: false,
    overrideAccess: true,
    select: { label: true, zostaloG: true, ostrzegajPonizejG: true, chwilowoBrak: true },
  })
  return wynik.docs.map((o) => ({
    id: o.id,
    nazwa: o.label,
    zostaloG: o.zostaloG ?? null,
    ostrzegajPonizejG: o.ostrzegajPonizejG ?? null,
    chwilowoBrak: Boolean(o.chwilowoBrak),
  }))
}

function Wiersz({ w }: { w: WierszSzpul }) {
  return (
    <li className={`sklep-szpule__kolor sklep-szpule__kolor--${w.stan}`}>
      <span className="sklep-szpule__stan">{ETYKIETA_STANU[w.stan]}</span>
      <strong>{w.nazwa}</strong>
      <span>
        {w.potrzebaG > 0
          ? `potrzeba ok. ${gramy(w.potrzebaG)}, masz ${gramy(w.zostaloG)}`
          : `masz ${gramy(w.zostaloG)} (ostrzegam poniżej ${gramy(w.progG)})`}
        {!w.wystarczy && ` — brakuje ok. ${gramy(w.potrzebaG - w.zostaloG)}`}
      </span>
      <Link href={`/admin/collections/variantOptions/${w.id}`}>Uzupełnij stan</Link>
    </li>
  )
}

/** Sekcja „Filament” pulpitu: kolory kończące się, brakujące i te, których nie wystarczy na druk. */
export async function SekcjaSzpul({ payload, filament }: Props) {
  const wiersze = zestawienieSzpul(await koloryZeStanem(payload), filament)
  if (wiersze.length === 0) return null
  return (
    <section className="sklep-pulpit__sekcja sklep-szpule" aria-labelledby="pulpit-szpule">
      <h2 id="pulpit-szpule">Filament</h2>
      <p className="sklep-pulpit__opis">
        Kolory, w których kończy się filament albo nie wystarczy na opłacone zamówienia. Stan
        zmniejsza się sam, gdy oznaczasz zamówienia „W druku”.
      </p>
      <ul className="sklep-szpule__lista">
        {wiersze.map((w) => (
          <Wiersz key={w.id} w={w} />
        ))}
      </ul>
    </section>
  )
}
