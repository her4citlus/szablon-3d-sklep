import type { DetailedHTMLProps, HTMLAttributes } from 'react'

/** To, czego sklep używa z elementu <model-viewer> (pakiet @google/model-viewer). */
export interface ElementModelu extends HTMLElement {
  model?: {
    materials: {
      name: string
      pbrMetallicRoughness: { setBaseColorFactor(kolor: string): void }
    }[]
  }
  /** true, gdy model jest już wczytany (zdarzenie `load` mogło minąć). Przed rejestracją elementu: undefined. */
  loaded?: boolean
  dismissPoster(): void
}

type AtrybutyModelu = DetailedHTMLProps<HTMLAttributes<ElementModelu>, ElementModelu> & {
  src: string
  alt: string
  loading?: 'auto' | 'lazy' | 'eager'
  reveal?: 'auto' | 'manual'
  exposure?: string
  /** Pozostałe atrybuty elementu mają w nazwie myślnik, np. camera-orbit. */
  [atrybut: `${string}-${string}`]: string | undefined
}

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'model-viewer': AtrybutyModelu
    }
  }
}
