'use client'

import { createContext, useCallback, useContext, useMemo, useRef } from 'react'
import type { ReactNode, RefObject } from 'react'

interface Szuflada {
  /** Element <dialog> szuflady — podpina go SzufladaKoszyka. */
  dialog: RefObject<HTMLDialogElement | null>
  otworz: () => void
  zamknij: () => void
}

const Kontekst = createContext<Szuflada | null>(null)

/** Udostępnia otwieranie szuflady koszyka z nagłówka i ze strony produktu. */
export function DostawcaSzuflady({ children }: { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement | null>(null)

  const otworz = useCallback(() => {
    const element = dialog.current
    if (!element || element.open) return
    element.showModal()
    // Fokus na tytule: czytnik ogłasza „Koszyk”, a Tab prowadzi od początku szuflady.
    element.querySelector<HTMLElement>('#szuflada-tytul')?.focus()
  }, [])

  const zamknij = useCallback(() => {
    const element = dialog.current
    if (element?.open) element.close()
  }, [])

  const wartosc = useMemo(() => ({ dialog, otworz, zamknij }), [otworz, zamknij])

  return <Kontekst.Provider value={wartosc}>{children}</Kontekst.Provider>
}

export function useSzuflada(): Szuflada {
  const szuflada = useContext(Kontekst)
  if (!szuflada) throw new Error('useSzuflada wymaga DostawcaSzuflady w drzewie komponentów.')
  return szuflada
}
