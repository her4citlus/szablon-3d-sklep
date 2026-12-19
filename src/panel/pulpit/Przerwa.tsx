import Link from 'next/link'
import type { Payload } from 'payload'

import { dzisWPolsce, stanUrlopu, urlopZUstawien } from '@/lib/sklep/urlop'

/**
 * Punkt pulpitu przypominający o włączonej przerwie (Ustawienia sklepu → Przerwa) — żeby po
 * powrocie nie zostawić klientom paska „mamy przerwę” albo wstrzymanych zamówień.
 * Bez przerwy (albo po dniu powrotu) nic nie pokazuje.
 */
export async function PrzerwaNaPulpicie({ payload }: { payload: Payload }) {
  const ustawienia = await payload.findGlobal({
    slug: 'ustawienia-sklepu',
    depth: 0,
    overrideAccess: true,
  })
  const stan = stanUrlopu(urlopZUstawien(ustawienia.urlop), dzisWPolsce())
  if (!stan) return null
  const doKiedy = stan.powrotOpis
    ? `Wyłączy się sama ${stan.powrotOpis}.`
    : 'Nie ma daty powrotu, więc trwa, dopóki jej nie wyłączysz.'
  return (
    <section
      className="sklep-pulpit__sekcja sklep-przerwa"
      aria-labelledby="pulpit-przerwa"
      data-testid="pulpit-przerwa"
    >
      <h2 id="pulpit-przerwa">Przerwa jest włączona</h2>
      <p className="sklep-pulpit__opis">
        Klienci widzą na górze sklepu pasek: „{stan.komunikat.replace(/[.!]+$/, '')}”.{' '}
        {stan.bezZamowien
          ? 'Zamówienia są wstrzymane — nikt nie złoży nowego.'
          : 'Zamówienia przyjmujesz jak zwykle.'}{' '}
        {doKiedy}
      </p>
      <Link href="/admin/globals/ustawienia-sklepu">Zmień w Ustawieniach sklepu → Przerwa</Link>
    </section>
  )
}
