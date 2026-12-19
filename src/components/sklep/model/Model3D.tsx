'use client'

import { useEffect, useEffectEvent, useRef } from 'react'

import type { ElementModelu } from './model-viewer'

/** Nazwa materiału w plikach GLB sklepu, który przyjmuje kolor filamentu. */
const MATERIAL_FILAMENTU = 'filament'

/**
 * Jasność sceny dobrana pomiarem na zrzutach: przy 0.7 (mapowanie tonów „neutral”) oświetlony
 * bok modelu ma kolor próbki filamentu z dokładnością do kilku jednostek na kanał
 * (Terakota #D9653B → #E06433, Kreda #ECE8DF → #EDE9E0). Przy 0.9 model był wyraźnie jaśniejszy.
 */
const EKSPOZYCJA = '0.7'

/**
 * Dekodery modeli skompresowanych (Draco, tekstury KTX2) z serwera sklepu, nie z www.gstatic.com
 * (domyślnie model-viewer pobiera je od Google). Pliki: public/dekodery (pochodzenie w LICENCJE.txt).
 * Dekoder meshopt jest już w paczce model-viewer; jego `meshoptDecoderLocation` wczytuje zwykły
 * skrypt (nie moduł), a three ma tylko wersję modułową — dlatego zostaje nieustawiony, jak dotąd.
 */
export const DEKODERY_MODELI = {
  dracoDecoderLocation: '/dekodery/draco/',
  ktx2TranscoderLocation: '/dekodery/basis/',
} as const

/** Konfiguracja, którą <model-viewer> czyta z `self.ModelViewerElement` przy tworzeniu elementu. */
export function ustawDekoderyLokalne(): void {
  const okno = self as typeof self & { ModelViewerElement?: Record<string, unknown> }
  okno.ModelViewerElement = { ...okno.ModelViewerElement, ...DEKODERY_MODELI }
}

interface Model3DProps {
  src: string
  alt: string
  /** Kolor filamentu, np. #D9653B. Zmiana przemalowuje model bez ponownego wczytywania. */
  hex: string
  czyUkryty?: boolean
  naGotowy?: () => void
  naBlad?: () => void
}

function pomaluj(element: ElementModelu | null, hex: string) {
  const materialy = element?.model?.materials
  if (!materialy) return
  const filament = materialy.find((m) => m.name === MATERIAL_FILAMENTU) ?? materialy[0]
  filament?.pbrMetallicRoughness.setBaseColorFactor(hex)
}

/**
 * Obracany model 3D. Biblioteka <model-viewer> (z three.js) jest duża, więc dociąga się dopiero
 * w przeglądarce i tylko na stronach, które renderują ten komponent (główna i produkt).
 */
export function Model3D({ src, alt, hex, czyUkryty = false, naGotowy, naBlad }: Model3DProps) {
  const element = useRef<ElementModelu | null>(null)

  const przyWczytaniu = useEffectEvent(() => {
    pomaluj(element.current, hex)
    element.current?.dismissPoster()
    naGotowy?.()
  })
  const przyBledzie = useEffectEvent(() => naBlad?.())

  useEffect(() => {
    const wezel = element.current
    if (!wezel) return
    const naWczytanie = () => przyWczytaniu()
    const naBladModelu = () => przyBledzie()
    // Przy ograniczonym ruchu model stoi w miejscu; obrócić go można nadal ręcznie.
    const czyMniejRuchu = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    wezel.toggleAttribute('auto-rotate', !czyMniejRuchu)
    wezel.addEventListener('load', naWczytanie)
    wezel.addEventListener('error', naBladModelu)
    // Przy drugim wejściu biblioteka jest już zarejestrowana, a GLB w pamięci podręcznej: element
    // bywa wczytany, zanim dopniemy nasłuch, i zdarzenie `load` już nie przyjdzie.
    if (wezel.loaded) naWczytanie()
    // Przed importem: element czyta lokalizacje dekoderów, gdy biblioteka go zarejestruje.
    ustawDekoderyLokalne()
    import('@google/model-viewer').catch(naBladModelu)
    return () => {
      wezel.removeEventListener('load', naWczytanie)
      wezel.removeEventListener('error', naBladModelu)
    }
  }, [])

  useEffect(() => {
    pomaluj(element.current, hex)
  }, [hex])

  return (
    <model-viewer
      ref={element}
      src={src}
      alt={alt}
      hidden={czyUkryty}
      loading="eager"
      reveal="manual"
      camera-controls=""
      disable-zoom=""
      disable-pan=""
      interaction-prompt="none"
      touch-action="pan-y"
      environment-image="neutral"
      tone-mapping="neutral"
      exposure={EKSPOZYCJA}
      shadow-intensity="0.55"
      shadow-softness="1"
      // Promień ponad domyślne 105% zostawia powietrze wokół modelu.
      camera-orbit="-30deg 74deg 130%"
      min-camera-orbit="auto 30deg auto"
      max-camera-orbit="auto 96deg 400%"
      auto-rotate-delay="0"
      rotation-per-second="12deg"
    />
  )
}
