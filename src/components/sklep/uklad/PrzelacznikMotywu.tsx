'use client'

import { useEffect } from 'react'

import { KLUCZ_MOTYWU } from '@/components/sklep/uklad/motyw'

/**
 * Przełącza motyw jasny/nocny: zmienia atrybut data-motyw na <html> i zapamiętuje wybór.
 * Oba podpisy są w HTML, a widoczny wybiera CSS po data-motyw — serwer nie zna wyboru z przeglądarki.
 */
export function PrzelacznikMotywu() {
  // Skrypt z <head> nie wykonuje się, gdy stronę rysuje przeglądarka (np. powłoka błędu Next),
  // więc zapamiętany motyw przywracamy też tutaj. Zwykle to nic nie zmienia.
  useEffect(() => {
    try {
      const zapisany = window.localStorage.getItem(KLUCZ_MOTYWU)
      const korzen = document.documentElement
      if ((zapisany === 'jasny' || zapisany === 'nocny') && korzen.dataset.motyw !== zapisany) {
        korzen.dataset.motyw = zapisany
      }
    } catch {
      // Bez dostępu do pamięci przeglądarki zostaje motyw domyślny sklepu.
    }
  }, [])

  const przelacz = () => {
    const korzen = document.documentElement
    const nowy = korzen.dataset.motyw === 'nocny' ? 'jasny' : 'nocny'
    korzen.dataset.motyw = nowy
    try {
      window.localStorage.setItem(KLUCZ_MOTYWU, nowy)
    } catch {
      // Tryb prywatny albo zablokowana pamięć: motyw działa do odświeżenia strony.
    }
  }

  return (
    <button className="stopka__motyw" type="button" onClick={przelacz}>
      <span data-gdy-motyw="jasny">Motyw nocny</span>
      <span data-gdy-motyw="nocny">Motyw jasny</span>
    </button>
  )
}
