'use client'

import { useSyncExternalStore } from 'react'

import { dzisWPolsce, stanUrlopu, type StanUrlopu, type Urlop } from '@/lib/sklep/urlop'

/** Zegar nie wysyła zdarzeń: dzień czytamy przy każdym renderze, bez subskrypcji. */
const bezSubskrypcji = () => () => {}

/**
 * Stan przerwy w komponentach klienckich. HTML z serwera i hydracja liczą dzień z serwera
 * (`dzisSerwera`), więc się zgadzają; zaraz po hydracji React liczy stan od nowa dniem z zegara
 * przeglądarki. Strona z cache wygenerowana przed dniem powrotu nie pokaże więc paska po powrocie.
 */
export function useStanUrlopu(urlop: Urlop | null, dzisSerwera: string): StanUrlopu | null {
  const dzis = useSyncExternalStore(bezSubskrypcji, dzisWPolsce, () => dzisSerwera)
  return stanUrlopu(urlop, dzis)
}
