'use client'

/**
 * Wspólne zachowanie formularzy witryny przy wysyłce: przycisk nieaktywny do hydratacji,
 * strażnik przed drugim wysłaniem w trakcie pierwszego i fokus na polu z błędem po renderze.
 */
import { useEffect, useRef, useSyncExternalStore, type BaseSyntheticEvent } from 'react'
import type { FieldErrors, FieldValues, Path, UseFormSetFocus } from 'react-hook-form'

const bezSubskrypcji = () => () => {}

/**
 * `false` w HTML z serwera i podczas hydratacji, `true` po niej. Do hydratacji przycisk wysyłki
 * ma `disabled`: kliknięcie wysłałoby formularz natywnie, zanim React podepnie obsługę.
 */
export function useZamontowano(): boolean {
  return useSyncExternalStore(
    bezSubskrypcji,
    () => true,
    () => false,
  )
}

/**
 * Obsługa `onSubmit`, która w trakcie wysyłki ignoruje kolejne wysłania (Enter, drugie kliknięcie).
 * Przycisk w tym czasie ma `aria-disabled`, a nie `disabled` — `disabled` zdjąłby z niego fokus.
 * Znacznik w refie, nie w stanie: drugie zdarzenie przychodzi, zanim React zdąży przerysować.
 */
export function useWysylka(
  obsluga: (zdarzenie?: BaseSyntheticEvent) => Promise<void>,
): (zdarzenie?: BaseSyntheticEvent) => Promise<void> {
  const wToku = useRef(false)
  return async (zdarzenie) => {
    if (wToku.current) {
      zdarzenie?.preventDefault()
      return
    }
    wToku.current = true
    try {
      await obsluga(zdarzenie)
    } finally {
      wToku.current = false
    }
  }
}

/**
 * Fokus na polu z błędem dopiero po renderze, gdy pole ma już `aria-invalid` i opis błędu —
 * czytnik ekranu ogłasza wtedy pole razem z błędem. Zwraca funkcję, która zapamiętuje pole;
 * fokus pada w efekcie po najbliższym renderze (ustawienie błędu zawsze go wywołuje).
 */
export function useFokusPoRenderze<T extends FieldValues>(
  setFocus: UseFormSetFocus<T>,
): (pole: Path<T>) => void {
  const doFokusu = useRef<Path<T> | null>(null)
  useEffect(() => {
    const pole = doFokusu.current
    if (!pole) return
    doFokusu.current = null
    setFocus(pole)
  })
  return (pole) => {
    doFokusu.current = pole
  }
}

/**
 * Drugi argument `handleSubmit` przy `useForm({ shouldFocusError: false })`: fokus na pierwszym
 * polu z błędem walidacji (kolejność rejestracji = kolejność pól na stronie), ale po renderze.
 */
export function naPierwszyBlad<T extends FieldValues>(
  fokusNa: (pole: Path<T>) => void,
): (bledy: FieldErrors<T>) => void {
  return (bledy) => {
    const pierwsze = Object.keys(bledy)[0]
    if (pierwsze) fokusNa(pierwsze as Path<T>)
  }
}
