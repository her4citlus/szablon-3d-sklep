import type { CollectionConfig } from 'payload'

import {
  FixedToolbarFeature,
  InlineToolbarFeature,
  lexicalEditor,
} from '@payloadcms/richtext-lexical'
import path from 'path'
import { fileURLToPath } from 'url'

import { adminOnly } from '@/access/adminOnly'
import { GRUPY } from '@/panel/etykiety'
import {
  MAKS_OBRAZ_BAJTY,
  TYPY_OBRAZOW,
  limitRozmiaru,
  naglowkiPlikuPublicznego,
} from '@/lib/bezpieczenstwo/pliki'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export const Media: CollectionConfig = {
  admin: {
    group: GRUPY.katalog,
    description: 'Zdjęcia produktów i grafiki stron (JPG, PNG, WebP).',
  },
  labels: { singular: 'Plik', plural: 'Zdjęcia i pliki' },
  slug: 'media',
  access: {
    create: adminOnly,
    delete: adminOnly,
    read: () => true,
    update: adminOnly,
  },
  fields: [
    {
      name: 'alt',
      label: 'Opis zdjęcia',
      type: 'text',
      admin: {
        description: 'Co widać na zdjęciu — czytają go czytniki ekranu i wyszukiwarki.',
      },
      required: true,
    },
    {
      name: 'caption',
      label: 'Podpis pod zdjęciem',
      type: 'richText',
      editor: lexicalEditor({
        features: ({ rootFeatures }) => {
          return [...rootFeatures, FixedToolbarFeature(), InlineToolbarFeature()]
        },
      }),
    },
  ],
  hooks: {
    beforeOperation: [limitRozmiaru(MAKS_OBRAZ_BAJTY)],
  },
  upload: {
    staticDir: path.resolve(dirname, '../../public/media'),
    // Tylko obrazy rastrowe; SVG wyłączone (może zawierać skrypty).
    mimeTypes: TYPY_OBRAZOW,
    // Odczyt publiczny, więc przeglądarka może zapamiętać zdjęcie (src/lib/bezpieczenstwo/pliki.ts).
    modifyResponseHeaders: naglowkiPlikuPublicznego,
  },
}
