'use client'

import { useNav, usePreferences } from '@payloadcms/ui'
import { type ReactNode, useEffect } from 'react'

/**
 * Od tej szerokości menu panelu jest rozwinięte. Payload zwija je przy szerokości do 1440 px
 * włącznie (punkt `l` w `@payloadcms/ui`), choć do 1024 px menu stoi obok treści, a nie na niej —
 * na typowym ekranie 1440×900 sprzedawca widział po zalogowaniu zwinięte menu bez podpisów.
 */
export const SZEROKI_EKRAN = '(min-width: 1280px)'

/** Klucz preferencji menu w Payload (`PREFERENCE_KEYS.NAV`). */
const PREFERENCJA_MENU = 'nav'

/**
 * Rozwinąć menu? Tak na szerokim ekranie, chyba że sprzedawca sam je zwinął — przycisk menu
 * zapisuje wtedy `{ open: false }` (Payload zapisuje wybór tylko na ekranie szerszym niż 1440 px).
 */
export function czyRozwinacMenu(szerokiEkran: boolean, preferencja: unknown): boolean {
  if (!szerokiEkran) return false
  const zwiniete =
    typeof preferencja === 'object' &&
    preferencja !== null &&
    (preferencja as { open?: unknown }).open === false
  return !zwiniete
}

/**
 * Dostawca panelu (`admin.components.providers`), leży wewnątrz dostawcy menu Payload. Rozwija menu
 * po tym, jak Payload je zwinie: efekt dziecka działa przed efektem rodzica, więc rozwinięcie idzie
 * w następnym zadaniu (`setTimeout`), a nie od razu.
 */
export function MenuRozwiniete({ children }: { children?: ReactNode }) {
  const { hydrated, setNavOpen } = useNav()
  const { getPreference } = usePreferences()

  useEffect(() => {
    if (!hydrated) return
    const ekran = window.matchMedia(SZEROKI_EKRAN)
    let aktywny = true
    const sprawdz = () => {
      if (!ekran.matches) return
      void getPreference(PREFERENCJA_MENU).then((preferencja) => {
        if (aktywny && czyRozwinacMenu(ekran.matches, preferencja)) setNavOpen(true)
      })
    }
    const odlozone = setTimeout(sprawdz, 0)
    ekran.addEventListener('change', sprawdz)
    return () => {
      aktywny = false
      clearTimeout(odlozone)
      ekran.removeEventListener('change', sprawdz)
    }
  }, [hydrated, getPreference, setNavOpen])

  return <>{children}</>
}
