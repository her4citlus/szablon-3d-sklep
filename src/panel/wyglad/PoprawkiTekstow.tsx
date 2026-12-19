'use client'

import { useTranslation } from '@payloadcms/ui'
import { type ReactNode, useEffect } from 'react'

import { poprawTekstyPanelu } from './teksty'

/**
 * Dostawca panelu (`admin.components.providers`): poprawia teksty, które Payload składa w kodzie
 * komponentów (`src/panel/wyglad/teksty.ts`) — przy pierwszym wyświetleniu i po każdej zmianie
 * widoku. Obserwator zbiera zmiany do jednej klatki; poprawki są idempotentne, więc własne zmiany
 * nie wywołują kolejnych.
 */
export function PoprawkiTekstow({ children }: { children?: ReactNode }) {
  const { t } = useTranslation()
  const szukaj = t('general:searchBy', { label: '' })
  const lub = t('general:or')

  useEffect(() => {
    const slowa = { szukaj, lub }
    let klatka = 0
    const popraw = () => {
      klatka = 0
      poprawTekstyPanelu(document.body, slowa)
    }
    popraw()
    const obserwator = new MutationObserver(() => {
      if (klatka === 0) klatka = window.requestAnimationFrame(popraw)
    })
    obserwator.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['placeholder', 'aria-label'],
    })
    return () => {
      obserwator.disconnect()
      if (klatka !== 0) window.cancelAnimationFrame(klatka)
    }
  }, [szukaj, lub])

  return <>{children}</>
}
