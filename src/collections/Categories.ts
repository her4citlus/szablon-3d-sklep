import type { CollectionConfig } from 'payload'

import { adminOnly } from '@/access/adminOnly'
import { GRUPY } from '@/panel/etykiety'
import { hookiOdswiezania } from '@/lib/sklep/odswiezanie'
import { poleAdresu } from '@/panel/katalog/adresWSklepie'

export const Categories: CollectionConfig = {
  slug: 'categories',
  access: {
    create: adminOnly,
    delete: adminOnly,
    read: () => true,
    update: adminOnly,
  },
  admin: {
    useAsTitle: 'title',
    group: GRUPY.katalog,
    description: 'Działy sklepu, np. „Na biurko”. Produkt może należeć do kilku kategorii.',
    defaultColumns: ['title', 'slug', 'kolejnosc'],
  },
  labels: { singular: 'Kategoria', plural: 'Kategorie' },
  defaultSort: 'kolejnosc',
  hooks: hookiOdswiezania,
  fields: [
    {
      name: 'title',
      label: 'Nazwa',
      type: 'text',
      required: true,
    },
    {
      name: 'opis',
      label: 'Opis',
      type: 'textarea',
    },
    {
      name: 'kolejnosc',
      label: 'Kolejność',
      type: 'number',
      defaultValue: 0,
      admin: { position: 'sidebar', description: 'Mniejsza liczba = wyżej na liście.' },
    },
    poleAdresu(),
  ],
}
