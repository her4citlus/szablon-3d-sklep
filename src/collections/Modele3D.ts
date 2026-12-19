import type { CollectionConfig } from 'payload'
import path from 'path'
import { fileURLToPath } from 'url'

import { adminOnly } from '@/access/adminOnly'
import { GRUPY } from '@/panel/etykiety'
import {
  MAKS_GLB_BAJTY,
  limitRozmiaru,
  naglowkiPlikuPublicznego,
  tylkoGlb,
} from '@/lib/bezpieczenstwo/pliki'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

/** Pliki modeli 3D (GLB) pokazywane na stronie produktu. Odczyt publiczny, zmiany tylko administrator. */
export const Modele3D: CollectionConfig = {
  slug: 'modele3d',
  access: {
    create: adminOnly,
    delete: adminOnly,
    read: () => true,
    update: adminOnly,
  },
  admin: {
    group: GRUPY.katalog,
    description: 'Pliki GLB do obracanego podglądu na stronie produktu.',
    useAsTitle: 'filename',
  },
  labels: { singular: 'Model 3D', plural: 'Modele 3D' },
  fields: [
    {
      name: 'opis',
      label: 'Opis',
      type: 'text',
    },
  ],
  hooks: {
    // application/octet-stream jest dopuszczony niżej, więc o formacie decyduje nagłówek pliku.
    beforeOperation: [limitRozmiaru(MAKS_GLB_BAJTY), tylkoGlb],
  },
  upload: {
    staticDir: path.resolve(dirname, '../../public/modele3d'),
    // GLB bywa rozpoznawany jako model/gltf-binary albo jako zwykły strumień bajtów.
    mimeTypes: ['model/gltf-binary', 'application/octet-stream'],
    // Model (do 30 MB) nie jest pobierany przy każdej wizycie (src/lib/bezpieczenstwo/pliki.ts).
    modifyResponseHeaders: naglowkiPlikuPublicznego,
  },
}
