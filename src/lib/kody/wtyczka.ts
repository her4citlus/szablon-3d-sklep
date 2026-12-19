/**
 * Kody na darmową dostawę jako wtyczka Payload: kolekcja „Kody rabatowe” (panel, grupa „Sprzedaż”)
 * i endpoint sprawdzenia kodu w formularzu zamówienia (`POST /api/kod-rabatowy`).
 */
import type { Plugin } from 'payload'

import { KodyRabatowe } from '@/collections/KodyRabatowe'
import { endpointKoduRabatowego } from './endpoint'

export const kodyRabatowe: Plugin = (config) => ({
  ...config,
  collections: [...(config.collections ?? []), KodyRabatowe],
  endpoints: [...(config.endpoints ?? []), endpointKoduRabatowego],
})
