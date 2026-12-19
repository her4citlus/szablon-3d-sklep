import type {
  CollectionAfterDeleteHook,
  CollectionBeforeChangeHook,
  CollectionConfig,
} from 'payload'

import { adminOnly } from '@/access/adminOnly'
import { usunPlik } from '@/lib/drukZPliku/plik'
import { ETYKIETY_STANU_ZAPYTANIA, MAKS_UWAG, STANY_ZAPYTANIA } from '@/lib/drukZPliku/stale'
import { GRUPY } from '@/panel/etykiety'
import { komponentyKwoty, walidujGrosze } from '@/panel/kwota/pole'

/** Data zmiany stanu — od niej liczą się terminy porządków (`src/lib/drukZPliku/porzadki.ts`). */
const zapiszZmianeStanu: CollectionBeforeChangeHook = ({ data, originalDoc, operation }) => {
  if (operation === 'create' || (data.stan && data.stan !== originalDoc?.stan)) {
    return { ...data, stanZmienionyO: new Date().toISOString() }
  }
  return data
}

/** Usunięcie zapytania (w panelu albo w porządkach) usuwa też plik z dysku. Błąd tylko do logu. */
const usunPlikZapytania: CollectionAfterDeleteHook = async ({ doc, req }) => {
  const nazwa = (doc as { plik?: { naDysku?: unknown } }).plik?.naDysku
  if (typeof nazwa !== 'string') return doc
  try {
    await usunPlik(nazwa)
  } catch (blad) {
    req.payload.logger.error({
      err: blad,
      msg: `Zapytanie o druk ${String(doc.id)}: nie udało się usunąć pliku z dysku.`,
    })
  }
  return doc
}

const tylkoOdczyt = { readOnly: true } as const

/**
 * Zapytania o druk z pliku klienta (formularz `/druk-z-pliku`). Tworzy je wyłącznie endpoint
 * formularza (`src/lib/drukZPliku/endpoint.ts`, Local API z `overrideAccess`): ogólne API kolekcji
 * nie pozwala nikomu tworzyć, a czytać, zmieniać i usuwać — tylko administratorowi.
 * Plik leży poza katalogiem publicznym; pobiera się go przyciskiem w zapytaniu.
 */
export const ZapytaniaODruk: CollectionConfig = {
  slug: 'zapytania-o-druk',
  labels: { singular: 'Zapytanie o druk', plural: 'Zapytania o druk' },
  access: {
    create: () => false,
    read: adminOnly,
    update: adminOnly,
    delete: adminOnly,
  },
  admin: {
    group: GRUPY.sprzedaz,
    description:
      'Prośby o wycenę druku z pliku klienta. Pobierz plik, wpisz cenę i odpowiedź, zapisz i wyślij wycenę. Zamknięte i odrzucone znikają po 30 dniach, bez odpowiedzi po 90 dniach.',
    useAsTitle: 'imie',
    defaultColumns: ['imie', 'stan', 'kolor', 'ilosc', 'createdAt'],
    listSearchableFields: ['imie', 'email'],
  },
  defaultSort: '-createdAt',
  hooks: {
    beforeChange: [zapiszZmianeStanu],
    afterDelete: [usunPlikZapytania],
  },
  fields: [
    {
      name: 'stan',
      label: 'Stan',
      type: 'select',
      required: true,
      defaultValue: 'nowe',
      index: true,
      options: STANY_ZAPYTANIA.map((stan) => ({
        label: ETYKIETY_STANU_ZAPYTANIA[stan],
        value: stan,
      })),
      admin: { position: 'sidebar' },
    },
    {
      name: 'stanZmienionyO',
      label: 'Stan zmieniony',
      type: 'date',
      index: true,
      admin: { position: 'sidebar', ...tylkoOdczyt, date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      name: 'wycenaWyslanaO',
      label: 'Wycena wysłana',
      type: 'date',
      admin: { position: 'sidebar', ...tylkoOdczyt, date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      type: 'row',
      fields: [
        { name: 'imie', label: 'Imię', type: 'text', required: true, admin: tylkoOdczyt },
        { name: 'email', label: 'E-mail', type: 'email', required: true, admin: tylkoOdczyt },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'kolor',
          label: 'Materiał i kolor',
          type: 'text',
          required: true,
          admin: tylkoOdczyt,
        },
        {
          name: 'ilosc',
          label: 'Liczba sztuk',
          type: 'number',
          required: true,
          min: 1,
          admin: tylkoOdczyt,
        },
      ],
    },
    {
      name: 'uwagi',
      label: 'Uwagi klienta',
      type: 'textarea',
      maxLength: MAKS_UWAG,
      admin: tylkoOdczyt,
    },
    {
      name: 'plik',
      label: 'Plik modelu',
      type: 'group',
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'nazwa', label: 'Nazwa od klienta', type: 'text', admin: tylkoOdczyt },
            { name: 'rozmiar', label: 'Rozmiar (bajty)', type: 'number', admin: tylkoOdczyt },
            {
              name: 'rodzaj',
              label: 'Format',
              type: 'select',
              options: [
                { label: 'STL', value: 'stl' },
                { label: '3MF', value: '3mf' },
              ],
              admin: tylkoOdczyt,
            },
          ],
        },
        {
          // Losowa nazwa pliku w dane/zapytania-o-druk/. Ustawia ją tylko endpoint formularza.
          name: 'naDysku',
          type: 'text',
          access: { create: () => false, update: () => false },
          admin: { hidden: true },
        },
      ],
    },
    {
      name: 'akcje',
      type: 'ui',
      admin: { components: { Field: '@/panel/drukZPliku/PlikIWycena#PlikIWycena' } },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'cenaGrosze',
          label: 'Cena za całość',
          type: 'number',
          min: 0,
          validate: walidujGrosze,
          admin: {
            description:
              'Kwota w złotych za wszystkie sztuki, np. 89,00. Trafia do e-maila z wyceną.',
            components: komponentyKwoty(),
          },
        },
      ],
    },
    {
      name: 'odpowiedz',
      label: 'Odpowiedź dla klienta',
      type: 'textarea',
      maxLength: 2000,
      admin: {
        description:
          'Np. termin wykonania i uwagi o modelu. Trafia do e-maila z wyceną razem z ceną.',
      },
    },
    { name: 'zgodaO', label: 'Zgoda na przetwarzanie danych', type: 'date', admin: tylkoOdczyt },
  ],
}
