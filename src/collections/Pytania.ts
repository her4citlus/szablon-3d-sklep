import type { CollectionConfig } from 'payload'

import { adminOnly } from '@/access/adminOnly'
import { GRUPY } from '@/panel/etykiety'
import { hookiOdswiezania } from '@/lib/sklep/odswiezanie'

/** Pytania i odpowiedzi pokazywane na stronie głównej. */
export const Pytania: CollectionConfig = {
  slug: 'pytania',
  access: {
    create: adminOnly,
    delete: adminOnly,
    read: () => true,
    update: adminOnly,
  },
  admin: {
    group: GRUPY.tresc,
    description: 'Pytania i odpowiedzi pokazywane na stronie głównej sklepu.',
    useAsTitle: 'pytanie',
    defaultColumns: ['pytanie', 'kolejnosc'],
  },
  labels: { singular: 'Pytanie', plural: 'Pytania' },
  defaultSort: 'kolejnosc',
  hooks: hookiOdswiezania,
  fields: [
    { name: 'pytanie', label: 'Pytanie', type: 'text', required: true },
    { name: 'odpowiedz', label: 'Odpowiedź', type: 'textarea', required: true },
    {
      name: 'kolejnosc',
      label: 'Kolejność',
      type: 'number',
      defaultValue: 0,
      admin: { position: 'sidebar' },
    },
  ],
}
