/**
 * Transakcje — rozszerzenie kolekcji `transactions` z `@payloadcms/plugin-ecommerce`.
 * Pole `status` wtyczki zostaje (pending → succeeded / failed / expired). Dokładamy dostawcę,
 * identyfikator płatności u dostawcy (po nim webhook znajduje transakcję) i klucz idempotencji.
 * Dostęp: administrator tylko czyta (poza menu panelu, pod adresem kolekcji). Transakcje tworzy i zmienia
 * wyłącznie kod serwera (`overrideAccess: true`): składanie zamówienia, webhook, zmiana stanu.
 * Nie da się ich usunąć — to ślad płatności.
 */
import type { CollectionOverride } from '@payloadcms/plugin-ecommerce/types'

import { isAdmin } from '@/access/isAdmin'
import { ETYKIETY_DOSTAWCY } from '@/panel/etykiety'
import { ID_DOSTAWCOW } from '@/lib/zamowienie/statusy'
import { POLA_NIEZMIENNE_TRANSAKCJI, zablokujPoUtworzeniu } from './Zamowienia/wyjasnienia'

export const TransakcjeOverride: CollectionOverride = ({ defaultCollection }) => ({
  ...defaultCollection,
  labels: { singular: 'Transakcja', plural: 'Transakcje' },
  access: {
    ...defaultCollection.access,
    create: () => false,
    delete: () => false,
    read: isAdmin,
    update: () => false,
  },
  admin: {
    ...defaultCollection.admin,
    // Poza menu (sprzedawca widzi płatność na karcie zamówienia); adres /admin/collections/transactions działa.
    group: false,
    description:
      'Zapis prób płatności, tylko do odczytu. Przydaje się przy wyjaśnianiu wpłaty z operatorem płatności.',
    defaultColumns: ['createdAt', 'order', 'dostawca', 'amount', 'status'],
  },
  // Kwoty, pozycje i dane płatności niezmienialne przez API po utworzeniu (A-14); serwer zmienia je
  // lokalnym API z `overrideAccess: true`.
  fields: zablokujPoUtworzeniu(
    [
      // Pole wtyczki bez etykiety pokazywało się jako „Cart”.
      ...defaultCollection.fields.map((pole) =>
        'name' in pole && pole.name === 'cart' ? { ...pole, label: 'Koszyk' } : pole,
      ),
      {
        name: 'dostawca',
        label: 'Sposób płatności',
        type: 'select',
        index: true,
        options: ID_DOSTAWCOW.map((d) => ({ label: ETYKIETY_DOSTAWCY[d], value: d })),
        admin: { position: 'sidebar', readOnly: true },
      },
      {
        name: 'idPlatnosci',
        label: 'Numer płatności u operatora',
        type: 'text',
        unique: true,
        index: true,
        admin: { position: 'sidebar', readOnly: true },
      },
      {
        name: 'adresPlatnosci',
        label: 'Adres strony płatności',
        type: 'text',
        admin: { readOnly: true },
      },
      {
        name: 'kluczIdempotencji',
        type: 'text',
        index: true,
        admin: { hidden: true },
      },
    ],
    POLA_NIEZMIENNE_TRANSAKCJI,
  ),
})
