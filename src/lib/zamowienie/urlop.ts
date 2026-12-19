/**
 * Serwerowa blokada zamówień na czas przerwy (Ustawienia sklepu → Przerwa, „Na czas przerwy nie
 * przyjmuj zamówień”). Ustawienia czytane przy każdym zamówieniu, bez cache witryny: data powrotu
 * liczy się według bieżącego dnia, a wyłączenie przerwy działa od razu.
 */
import type { Payload } from 'payload'

import { dzisWPolsce, komunikatWstrzymania, stanUrlopu, urlopZUstawien } from '@/lib/sklep/urlop'

/** Komunikat dla klienta, gdy przerwa wstrzymuje zamówienia, albo null, gdy można zamawiać. */
export async function komunikatPrzerwy(payload: Payload): Promise<string | null> {
  const ustawienia = await payload.findGlobal({
    slug: 'ustawienia-sklepu',
    depth: 0,
    overrideAccess: true,
  })
  const stan = stanUrlopu(urlopZUstawien(ustawienia.urlop), dzisWPolsce())
  return stan?.bezZamowien ? komunikatWstrzymania(stan) : null
}
