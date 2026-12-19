import { slugField } from 'payload'
import type { Field, RowField } from 'payload'

import { slugZNazwy } from '@/lib/sklep/slug'

const OPIS =
  'Końcówka adresu w sklepie, tworzona sama z nazwy przy pierwszym zapisie (polskie litery bez ogonków). Zmiana adresu opublikowanej rzeczy psuje stare linki, dlatego pole jest zablokowane.'

/** Pole „Adres w sklepie” (slug) produktów i kategorii: w bocznym panelu, zablokowane, z opisem. */
export function poleAdresu(): RowField {
  return slugField({
    slugify: slugZNazwy,
    overrides: (wiersz) => ({
      ...wiersz,
      fields: wiersz.fields.map((pole): Field => {
        if (!('name' in pole) || pole.name !== 'slug' || pole.type !== 'text') return pole
        return {
          ...pole,
          label: 'Adres w sklepie',
          admin: {
            ...pole.admin,
            description: OPIS,
            components: {
              ...pole.admin?.components,
              Field: {
                path: '@/panel/katalog/PoleAdresu#PoleAdresu',
                clientProps: { useAsSlug: 'title' },
              },
            },
          },
        }
      }),
    }),
  })
}
