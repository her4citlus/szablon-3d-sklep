import { dzisWWarszawie, opisDnia } from '@/lib/sklep/terminWysylki'
import type { Order } from '@/payload-types'

/**
 * Wiersz „Obiecana wysyłka” w podsumowaniu zamówienia: dzień wyliczony przy składaniu zamówienia
 * i podany klientowi w e-mailu (Treści sklepu → „Ile rzeczy drukujesz dziennie”). Bez terminu — nic.
 */
export function ObiecanaWysylka({
  zamowienie,
}: {
  zamowienie: Pick<Order, 'przewidywanaWysylka' | 'createdAt' | 'platnosc'>
}) {
  const dzien = zamowienie.przewidywanaWysylka
  if (!dzien || !/^\d{4}-\d{2}-\d{2}$/.test(dzien)) return null
  const czyPrzelew = zamowienie.platnosc?.dostawca === 'przelew'
  return (
    <div>
      <dt>Obiecana wysyłka</dt>
      <dd>
        <span>około {opisDnia(dzien, dzisWWarszawie(new Date(zamowienie.createdAt)))}</span>
        <span>
          {czyPrzelew
            ? 'wyliczone przy zamówieniu i podane w e-mailu, przy wpłacie tego samego dnia'
            : 'wyliczone przy zamówieniu i podane w e-mailu'}
        </span>
      </dd>
    </div>
  )
}
