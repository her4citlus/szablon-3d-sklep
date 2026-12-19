/**
 * Historia wersji i szkice tylko dla administratora (przegląd bezpieczeństwa).
 *
 * Payload bez `access.readVersions` wpuszcza do `/api/<kolekcja>/versions` każdego zalogowanego
 * (`payload/dist/auth/executeAccess.js`), a konto klienta zakłada każdy. Wersje produktów
 * i wariantów to szkice, nieopublikowane produkty i dawne ceny — klient ich nie potrzebuje
 * (witryna czyta tylko opublikowane dokumenty, panel jest dla administratora).
 *
 * Wtyczka działa na końcowej konfiguracji (po wtyczce ecommerce i nadpisaniach kolekcji), więc
 * obejmuje każdą kolekcję i global z `versions` — także te, które ktoś doda później. Ustawia
 * `readVersions` bezwarunkowo: łagodniejszą regułę z wtyczki albo z nadpisania i tak trzeba by
 * tu świadomie odblokować.
 */
import type { Plugin } from 'payload'

import { isAdmin } from '@/access/isAdmin'

export const wersjeTylkoDlaAdministratora: Plugin = (config) => ({
  ...config,
  collections: (config.collections ?? []).map((kolekcja) =>
    kolekcja.versions
      ? { ...kolekcja, access: { ...kolekcja.access, readVersions: isAdmin } }
      : kolekcja,
  ),
  globals: (config.globals ?? []).map((global) =>
    global.versions ? { ...global, access: { ...global.access, readVersions: isAdmin } } : global,
  ),
})
