'use client'

import { useCart } from '@payloadcms/plugin-ecommerce/client/react'
import Link from 'next/link'

import { czyKoszykZamowieniaWrocil } from '@/lib/sklep/koszyk'

interface PowrotDoKoszykaProps {
  /** Koszyk, z którego powstało anulowane zamówienie. */
  koszykId: number | string | null
}

/**
 * Na stronie anulowanego zamówienia: gdy serwer zwolnił koszyk (odrzucona albo wygasła płatność)
 * i ta przeglądarka nadal go trzyma, mówimy wprost, że rzeczy wróciły do koszyka, i prowadzimy do
 * zamówienia. Gdy koszyka tu nie ma (np. gość zaczął w międzyczasie nowy), nie obiecujemy niczego.
 */
export function PowrotDoKoszyka({ koszykId }: PowrotDoKoszykaProps) {
  const { cart } = useCart()
  if (!czyKoszykZamowieniaWrocil(cart, koszykId)) return null

  return (
    <div className="komunikat potwierdzenie__uwaga" data-testid="powrot-do-koszyka">
      <p>Rzeczy z tego zamówienia wróciły do koszyka. Możesz złożyć zamówienie jeszcze raz.</p>
      <div className="potwierdzenie__akcje">
        <Link className="przycisk przycisk-glowny" href="/zamowienie" data-testid="sprobuj-ponownie">
          Spróbuj ponownie
        </Link>
      </div>
    </div>
  )
}
