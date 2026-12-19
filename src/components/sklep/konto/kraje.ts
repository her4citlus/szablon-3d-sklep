import { defaultCountries } from '@payloadcms/plugin-ecommerce/client/react'

export const DOMYSLNY_KRAJ = 'PL'

export interface Kraj {
  kod: string
  nazwa: string
}

const nazwyKrajow = new Intl.DisplayNames(['pl'], { type: 'region' })

function nazwaKraju(kod: string, zapasowa: string): string {
  try {
    return nazwyKrajow.of(kod) ?? zapasowa
  } catch {
    return zapasowa
  }
}

/** Kraje obsługiwane przez wtyczkę sklepu, z polskimi nazwami, alfabetycznie. */
export const KRAJE: Kraj[] = defaultCountries
  .map((kraj) => {
    const kod = typeof kraj === 'string' ? kraj : kraj.value
    const etykieta = typeof kraj === 'string' || typeof kraj.label !== 'string' ? kod : kraj.label
    return { kod, nazwa: nazwaKraju(kod, etykieta) }
  })
  .sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl'))

export function nazwaKrajuZKodu(kod: string | null | undefined): string {
  if (!kod) return ''
  return KRAJE.find((kraj) => kraj.kod === kod)?.nazwa ?? kod
}
