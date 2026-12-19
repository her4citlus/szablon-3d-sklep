import { kodRabatowyWidok } from '@/lib/kody/widok'
import { formatujCene } from '@/lib/sklep/waluta'
import type { Order } from '@/payload-types'

/** Wiersz „kod DISCORD2026, dostawa taniej o 16,99 zł” w podsumowaniu zamówienia w panelu. */
export function OpisKodu({ zamowienie }: { zamowienie: Pick<Order, 'kodRabatowy'> }) {
  const kod = kodRabatowyWidok(zamowienie)
  if (!kod) return null
  return (
    <span>
      kod <strong>{kod.kod}</strong>, dostawa taniej o {formatujCene(kod.ulgaGrosze)}
    </span>
  )
}
