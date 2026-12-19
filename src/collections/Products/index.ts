import { CollectionOverride } from '@payloadcms/plugin-ecommerce/types'
import {
  MetaDescriptionField,
  MetaImageField,
  MetaTitleField,
  OverviewField,
  PreviewField,
} from '@payloadcms/plugin-seo/fields'
import {
  FixedToolbarFeature,
  HeadingFeature,
  HorizontalRuleFeature,
  InlineToolbarFeature,
  lexicalEditor,
} from '@payloadcms/richtext-lexical'
import { DefaultDocumentIDType, Field, Where } from 'payload'

import { odswiezPoUsunieciu } from '@/lib/sklep/odswiezanie'
import { GRUPY } from '@/panel/etykiety'
import { poleAdresu } from '@/panel/katalog/adresWSklepie'
import { szkiceZeSprawdzaniem } from '@/panel/katalog/szkice'
import { polaDruku } from './polaDruku'
import { poleNapisu } from './polaNapisu'
import { bezLimituMagazynu } from './bezLimituMagazynu'
import { przeliczCenyWariantow } from './przeliczCenyWariantow'
import { cenaWZlotych } from './cenaWZlotych'

// Przy wariantach ta cena też obowiązuje przy kasie: cena wariantu = cena bazowa + dopłata
// rozmiaru (hook `ustawCeneWariantu` w `@/collections/Warianty`, odczyt w `@/lib/zamowienie/pozycje`).
/** Pole zakładki SEO z polską etykietą i opisem; komponenty wtyczki zostają. */
function poPolsku<T extends Field>(pole: T, label: string, opis: string): T {
  return { ...pole, label, admin: { ...pole.admin, description: opis } }
}

const cenaProduktu = cenaWZlotych({
  opis: 'Cena, którą płaci klient (brutto), w złotych, np. 49,50. Przy włączonych wariantach to cena bazowa: cena każdego wariantu = ta cena + dopłata wybranego rozmiaru, liczona automatycznie. Po tej cenie sklep sortuje też produkty.',
})

export const ProductsCollection: CollectionOverride = ({ defaultCollection }) => ({
  ...defaultCollection,
  admin: {
    ...defaultCollection?.admin,
    group: GRUPY.katalog,
    description:
      'Wszystkie produkty sklepu. Klient widzi tylko opublikowane; szkic możesz spokojnie dopracować.',
    defaultColumns: ['miniatura', 'title', 'priceInPLN', 'categories', '_status'],
    listSearchableFields: ['title', 'krotkiOpis'],
    useAsTitle: 'title',
  },
  defaultPopulate: {
    ...defaultCollection?.defaultPopulate,
    title: true,
    slug: true,
    variantOptions: true,
    variants: true,
    enableVariants: true,
    gallery: true,
    priceInPLN: true,
    inventory: true,
    meta: true,
  },
  hooks: {
    ...defaultCollection?.hooks,
    // Obronę pól kwoty (`odrzucKwotyTekstem`) podpina `kwotyTylkoLiczba` w `payload.config.ts`.
    afterChange: [...(defaultCollection?.hooks?.afterChange ?? []), przeliczCenyWariantow],
    afterDelete: [...(defaultCollection?.hooks?.afterDelete ?? []), odswiezPoUsunieciu],
  },
  versions: szkiceZeSprawdzaniem(defaultCollection?.versions),
  fields: [
    {
      // Kolumna listy produktów; w formularzu nic nie pokazuje.
      name: 'miniatura',
      label: 'Zdjęcie',
      type: 'ui',
      admin: {
        components: {
          Cell: '@/panel/katalog/MiniaturaProduktu#MiniaturaProduktu',
          Field: '@/panel/katalog/MiniaturaProduktu#BezPola',
        },
      },
    },
    { name: 'title', label: 'Nazwa', type: 'text', required: true },
    {
      type: 'tabs',
      tabs: [
        {
          fields: [
            {
              name: 'description',
              type: 'richText',
              editor: lexicalEditor({
                features: ({ rootFeatures }) => {
                  return [
                    ...rootFeatures,
                    HeadingFeature({ enabledHeadingSizes: ['h1', 'h2', 'h3', 'h4'] }),
                    FixedToolbarFeature(),
                    InlineToolbarFeature(),
                    HorizontalRuleFeature(),
                  ]
                },
              }),
              label: 'Opis produktu',
              required: false,
            },
            {
              name: 'gallery',
              label: 'Galeria zdjęć',
              // Bez `labels` Payload pisał „Dodaj Gallery” i „Gallery 01”.
              labels: { singular: 'Zdjęcie', plural: 'Zdjęcia' },
              type: 'array',
              fields: [
                {
                  name: 'image',
                  label: 'Zdjęcie',
                  type: 'upload',
                  relationTo: 'media',
                  required: true,
                },
                {
                  name: 'variantOption',
                  label: 'Kolor na zdjęciu',
                  type: 'relationship',
                  relationTo: 'variantOptions',
                  admin: {
                    description:
                      'Jeśli zdjęcie pokazuje konkretny kolor filamentu, wybierz go — sklep pokaże to zdjęcie po kliknięciu próbki.',
                    condition: (data) => {
                      return data?.enableVariants === true && data?.variantTypes?.length > 0
                    },
                  },
                  filterOptions: ({ data }) => {
                    if (data?.enableVariants && data?.variantTypes?.length) {
                      const variantTypeIDs = data.variantTypes.map(
                        (item: DefaultDocumentIDType | { id?: DefaultDocumentIDType }) => {
                          if (typeof item === 'object' && item?.id) {
                            return item.id
                          }
                          return item
                        },
                      ) as DefaultDocumentIDType[]

                      if (variantTypeIDs.length === 0)
                        return {
                          variantType: {
                            in: [],
                          },
                        }

                      const query: Where = {
                        variantType: {
                          in: variantTypeIDs,
                        },
                      }

                      return query
                    }

                    return {
                      variantType: {
                        in: [],
                      },
                    }
                  },
                },
              ],
            },
          ],
          label: 'Treść',
        },
        {
          fields: [...polaDruku, poleNapisu],
          label: 'Druk 3D',
        },
        {
          fields: [
            ...defaultCollection.fields.map(bezLimituMagazynu).map(cenaProduktu),
            {
              name: 'relatedProducts',
              label: 'Produkty powiązane',
              type: 'relationship',
              filterOptions: ({ id }) => {
                if (id) {
                  return {
                    id: {
                      not_in: [id],
                    },
                  }
                }

                // ID comes back as undefined during seeding so we need to handle that case
                return {
                  id: {
                    exists: true,
                  },
                }
              },
              hasMany: true,
              relationTo: 'products',
            },
          ],
          label: 'Cena i warianty',
        },
        {
          name: 'meta',
          label: 'SEO',
          description:
            'Jak produkt wygląda w Google i po udostępnieniu linku. Puste pola: sklep weźmie nazwę, krótki opis i pierwsze zdjęcie produktu.',
          fields: [
            OverviewField({
              titlePath: 'meta.title',
              descriptionPath: 'meta.description',
              imagePath: 'meta.image',
              overrides: { label: 'Podsumowanie' },
            }),
            poPolsku(
              MetaTitleField({ hasGenerateFn: true }),
              'Tytuł w wyszukiwarce',
              'Tytuł strony produktu w Google, bez nazwy sklepu (sklep dopisze ją sam). Puste = nazwa produktu.',
            ),
            poPolsku(
              MetaImageField({ relationTo: 'media' }),
              'Obraz przy udostępnianiu',
              'Zdjęcie widoczne po wysłaniu linku (Facebook, Messenger). Puste = pierwsze zdjęcie z galerii.',
            ),
            poPolsku(
              MetaDescriptionField({}),
              'Opis w wyszukiwarce',
              'Jedno–dwa zdania pod tytułem w Google. Puste = krótki opis produktu.',
            ),
            PreviewField({
              // Adres w podglądzie z `generateURL` (src/plugins/index.ts).
              hasGenerateFn: true,
              titlePath: 'meta.title',
              descriptionPath: 'meta.description',
              overrides: { label: 'Podgląd w wyszukiwarce' },
            }),
          ],
        },
      ],
    },
    {
      name: 'nowosc',
      label: 'Nowość',
      type: 'checkbox',
      defaultValue: false,
      admin: { position: 'sidebar' },
    },
    {
      name: 'categories',
      label: 'Kategorie',
      type: 'relationship',
      admin: {
        position: 'sidebar',
        sortOptions: 'title',
      },
      hasMany: true,
      relationTo: 'categories',
    },
    poleAdresu(),
  ],
})
