'use client'

import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'

import { Ikona } from '@/components/sklep/Ikona'

interface OknoProps {
  otwarte: boolean
  tytul: string
  naZamkniecie: () => void
  children: ReactNode
}

/** Natywne okno modalne (`showModal`): Esc i przycisk zamykają, fokus wraca na przycisk otwierający. */
export function Okno({ otwarte, tytul, naZamkniecie, children }: OknoProps) {
  const okno = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = okno.current
    if (!dialog) return
    if (otwarte && !dialog.open) {
      dialog.showModal()
      dialog.querySelector<HTMLInputElement>('input, select')?.focus()
    } else if (!otwarte && dialog.open) {
      dialog.close()
    }
  }, [otwarte])

  return (
    <dialog className="okno" ref={okno} aria-labelledby="okno-tytul" onClose={naZamkniecie}>
      <div className="okno__glowka">
        <h2 className="okno__tytul" id="okno-tytul">
          {tytul}
        </h2>
        <button className="ikona-przycisk" type="button" aria-label="Zamknij" onClick={naZamkniecie}>
          <Ikona znak={X} />
        </button>
      </div>
      {otwarte && children}
    </dialog>
  )
}
