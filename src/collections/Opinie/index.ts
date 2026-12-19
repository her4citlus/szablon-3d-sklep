/**
 * Opinie kupujących o produktach.
 *
 * Dostęp:
 * - tworzenie: nikt przez REST ani panel — opinia powstaje wyłącznie przez
 *   `POST /api/zamowienie/:id/opinia` (`src/lib/opinie/endpoint.ts`), który sprawdza token zamówienia,
 *   stan „wysłane” i to, że produkt był w zamówieniu;
 * - odczyt: administrator wszystko; pozostali tylko opinie „widoczne” i bez pola `zamowienie`;
 * - zmiana i usuwanie: tylko administrator. Ocena, treść, podpis, produkt i zamówienie są po zapisie
 *   nie do zmiany (także przez REST) — sprzedawca zmienia tylko stan i swoją odpowiedź.
 *
 * Jedna opinia na produkt w jednym zamówieniu (indeks unikalny `zamowienie` + `produkt`).
 */
import type { Access, CollectionConfig, FieldHook } from 'payload'

import { adminOnly } from '@/access/adminOnly'
import { adminOnlyFieldAccess } from '@/access/adminOnlyFieldAccess'
import { checkRole } from '@/access/utilities'
import { ETYKIETY_STANU_OPINII, STAN_POCZATKOWY_OPINII, STANY_OPINII } from '@/lib/opinie/stany'
import {
  MAKS_DLUGOSC_ODPOWIEDZI,
  MAKS_DLUGOSC_PODPISU,
  MAKS_DLUGOSC_TRESCI,
  MAKS_OCENA,
  MIN_OCENA,
  oczyscTekst,
} from '@/lib/opinie/walidacja'
import { hookiOdswiezania } from '@/lib/sklep/odswiezanie'
import { GRUPY } from '@/panel/etykiety'
import type { User } from '@/payload-types'

const nigdy = () => false
/** Pole klienta: zapisuje je tylko endpoint opinii, potem nikt go nie zmienia. */
const odKlienta = { access: { update: nigdy }, admin: { readOnly: true } } as const

const czytanieOpinii: Access = ({ req }) => {
  if (req.user && checkRole(['admin'], req.user as unknown as User)) return true
  return { stan: { equals: 'widoczna' } }
}

const oczyscOdpowiedz: FieldHook = ({ value }) =>
  typeof value === 'string' ? oczyscTekst(value) || null : value

export const Opinie: CollectionConfig = {
  slug: 'opinie',
  access: {
    create: nigdy,
    delete: adminOnly,
    read: czytanieOpinii,
    update: adminOnly,
  },
  admin: {
    group: GRUPY.sprzedaz,
    description:
      'Opinie od klientów, którzy kupili produkt. Na stronie produktu pokazują się dopiero po zatwierdzeniu. ' +
      'Ukrywaj tylko opinie niezgodne z regulaminem (np. obraźliwe) — ukrywanie samych niskich ocen wprowadza klientów w błąd.',
    useAsTitle: 'podpis',
    defaultColumns: ['podpis', 'ocena', 'tresc', 'produkt', 'stan', 'createdAt'],
    listSearchableFields: ['tresc', 'podpis'],
    components: {
      beforeListTable: ['@/panel/opinie/FiltryOpinii#FiltryOpinii'],
    },
  },
  labels: { singular: 'Opinia', plural: 'Opinie' },
  typescript: { interface: 'Opinia' },
  defaultSort: '-createdAt',
  disableDuplicate: true,
  indexes: [{ fields: ['zamowienie', 'produkt'], unique: true }],
  hooks: hookiOdswiezania,
  fields: [
    {
      name: 'produkt',
      label: 'Produkt',
      type: 'relationship',
      relationTo: 'products',
      required: true,
      index: true,
      ...odKlienta,
    },
    {
      name: 'ocena',
      label: 'Ocena (1–5)',
      type: 'number',
      required: true,
      min: MIN_OCENA,
      max: MAKS_OCENA,
      ...odKlienta,
      admin: {
        ...odKlienta.admin,
        components: { Cell: '@/panel/opinie/KomorkaOceny#KomorkaOceny' },
      },
    },
    {
      name: 'tresc',
      label: 'Treść',
      type: 'textarea',
      required: true,
      maxLength: MAKS_DLUGOSC_TRESCI,
      ...odKlienta,
    },
    {
      name: 'podpis',
      label: 'Podpis',
      type: 'text',
      required: true,
      maxLength: MAKS_DLUGOSC_PODPISU,
      ...odKlienta,
    },
    {
      name: 'odpowiedz',
      label: 'Odpowiedź sklepu',
      type: 'textarea',
      maxLength: MAKS_DLUGOSC_ODPOWIEDZI,
      hooks: { beforeValidate: [oczyscOdpowiedz] },
      admin: {
        description:
          'Opcjonalnie. Pokazuje się pod opinią na stronie produktu. Po wpisaniu kliknij „Zapisz”.',
      },
    },
    {
      name: 'stan',
      label: 'Stan',
      type: 'select',
      required: true,
      index: true,
      defaultValue: STAN_POCZATKOWY_OPINII,
      options: STANY_OPINII.map((s) => ({ label: ETYKIETY_STANU_OPINII[s], value: s })),
      admin: {
        position: 'sidebar',
        description: 'Na stronie produktu widać tylko opinie „Widoczne”.',
        components: { Cell: '@/panel/opinie/KomorkaStanuOpinii#KomorkaStanuOpinii' },
      },
    },
    {
      name: 'zamowienie',
      label: 'Zamówienie',
      type: 'relationship',
      relationTo: 'orders',
      required: true,
      index: true,
      access: { read: adminOnlyFieldAccess, update: nigdy },
      admin: {
        position: 'sidebar',
        readOnly: true,
        description: 'Zamówienie, z którego pochodzi opinia. Klienci go nie widzą.',
      },
    },
  ],
}
