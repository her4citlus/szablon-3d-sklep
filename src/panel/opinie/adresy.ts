/** Adresy listy opinii w panelu. Bez importów serwerowych i bez `'use client'` — dla obu stron. */
import type { StanOpinii } from '@/lib/opinie/stany'

export const LISTA_OPINII = '/admin/collections/opinie'
export const PARAMETR_STANU_OPINII = 'where[and][0][stan][equals]'

/** Adres listy opinii w danym stanie (pulpit prowadzi tu do opinii czekających). */
export const adresListyOpinii = (stan: StanOpinii): string =>
  `${LISTA_OPINII}?${new URLSearchParams({ [PARAMETR_STANU_OPINII]: stan }).toString()}`
