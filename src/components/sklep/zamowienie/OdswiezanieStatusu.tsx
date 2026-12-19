'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

const ODSTEP_MS = 4000
const NAJWYZEJ_PROB = 12
const KONIEC_SPRAWDZANIA = 'Przestaliśmy sprawdzać — odśwież stronę później.'

/**
 * Po powrocie ze strony płatności potwierdzenie od operatora dociera do sklepu z opóźnieniem.
 * Ten komponent przez niecałą minutę odświeża dane strony, żeby stan zmienił się bez udziału klienta.
 * Stronę renderuje go tylko wtedy, gdy zamówienie czeka na potwierdzenie płatności online.
 * Po ostatniej próbie mówi, że strona przestała sprawdzać (region `status` istnieje od początku,
 * więc czytnik ekranu ogłosi to zdanie).
 */
export function OdswiezanieStatusu() {
  const router = useRouter()
  const proby = useRef(0)
  const [wyczerpane, ustawWyczerpane] = useState(false)

  useEffect(() => {
    const zegar = setInterval(() => {
      proby.current += 1
      router.refresh()
      if (proby.current >= NAJWYZEJ_PROB) {
        clearInterval(zegar)
        ustawWyczerpane(true)
      }
    }, ODSTEP_MS)
    return () => clearInterval(zegar)
  }, [router])

  return (
    <p className={wyczerpane ? 'komunikat' : 'vh'} role="status">
      {wyczerpane ? KONIEC_SPRAWDZANIA : ''}
    </p>
  )
}
