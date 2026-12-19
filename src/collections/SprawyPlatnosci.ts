/**
 * Sprawy „płatność do sprawdzenia”: każda sprawa płatności zamówienia to osobny, trwały wpis —
 * niezgodna kwota, brak potwierdzenia, zwrot, spór, druga wpłata (`src/platnosci/doWyjasnienia.ts`).
 * Nowa sprawa nigdy nie nadpisuje starszej. Powtórzone zdarzenie dostawcy ma ten sam `klucz`
 * (zamówienie, powód, id płatności, kwota), a unikalny indeks w bazie odrzuca drugi wpis także
 * przy dwóch równoległych dostawach tego samego zdarzenia.
 *
 * Tworzy je wyłącznie serwer (`overrideAccess`). Administrator czyta je i oznacza jako
 * rozstrzygnięte (z opcjonalną notatką); dane od dostawcy są tylko do odczytu. Rozstrzygnięcie NIE
 * zmienia stanu zamówienia ani płatności. Klient nie widzi spraw — także w swoim zamówieniu.
 */
import type { CollectionBeforeChangeHook, CollectionConfig, Field, FieldAccess } from 'payload'

import { adminOnly } from '@/access/adminOnly'
import { adminOnlyFieldAccess } from '@/access/adminOnlyFieldAccess'
import { ETYKIETY_POWODU, POWODY_DO_WYJASNIENIA } from '@/collections/Zamowienia/niezawodnosc'
import { GRUPY } from '@/panel/etykiety'
import { komponentyKwoty } from '@/panel/kwota/pole'

const nigdy: FieldAccess = () => false
/** Dane sprawy od dostawcy: zapisuje tylko serwer, czyta administrator. */
const odDostawcy = { create: nigdy, update: nigdy, read: adminOnlyFieldAccess }
const tylkoOdczyt = { readOnly: true } as const
const DATA_Z_GODZINA = { pickerAppearance: 'dayAndTime' } as const
export const MAKS_NOTATKI_SPRAWY = 2000

/**
 * Data i autor rozstrzygnięcia ustawiają się same przy zmianie pola „Rozstrzygnięta”; ponowne
 * otwarcie sprawy je czyści. Nic poza samą sprawą się nie zmienia.
 */
export const zapiszRozstrzygniecie: CollectionBeforeChangeHook = ({
  data,
  originalDoc,
  operation,
  req,
}) => {
  if (operation !== 'update' || typeof data?.rozstrzygnieta !== 'boolean') return data
  const bylo = Boolean(originalDoc?.rozstrzygnieta)
  if (data.rozstrzygnieta === bylo) return data
  if (!data.rozstrzygnieta) return { ...data, rozstrzygnietoO: null, rozstrzygnal: null }
  return {
    ...data,
    rozstrzygnietoO: new Date().toISOString(),
    rozstrzygnal: req.user?.collection === 'users' ? req.user.id : null,
  }
}

const polaOdDostawcy: Field[] = [
  {
    type: 'row',
    fields: [
      {
        name: 'powod',
        label: 'Powód',
        type: 'select',
        options: POWODY_DO_WYJASNIENIA.map((p) => ({ label: ETYKIETY_POWODU[p], value: p })),
        access: odDostawcy,
        admin: tylkoOdczyt,
      },
      {
        name: 'zgloszonoO',
        label: 'Zgłoszono',
        type: 'date',
        index: true,
        access: odDostawcy,
        admin: { ...tylkoOdczyt, date: DATA_Z_GODZINA },
      },
    ],
  },
  {
    type: 'row',
    fields: [
      {
        name: 'kwotaGrosze',
        label: 'Kwota od dostawcy',
        type: 'number',
        access: odDostawcy,
        admin: { ...tylkoOdczyt, components: komponentyKwoty() },
      },
      { name: 'waluta', label: 'Waluta', type: 'text', access: odDostawcy, admin: tylkoOdczyt },
      { name: 'dostawca', label: 'Dostawca', type: 'text', access: odDostawcy, admin: tylkoOdczyt },
      {
        name: 'idPlatnosci',
        label: 'Id płatności',
        type: 'text',
        access: odDostawcy,
        admin: tylkoOdczyt,
      },
    ],
  },
]

const polaRozstrzygniecia: Field[] = [
  {
    name: 'rozstrzygnieta',
    label: 'Rozstrzygnięta',
    type: 'checkbox',
    defaultValue: false,
    index: true,
    access: { create: nigdy, read: adminOnlyFieldAccess, update: adminOnlyFieldAccess },
    admin: {
      position: 'sidebar',
      description:
        'Zaznacz, gdy sprawa jest załatwiona (sprawdziłeś płatność u operatora i zrobiłeś, co trzeba). Stan zamówienia się nie zmieni.',
      components: { Cell: '@/panel/zamowienie/KomorkaSprawy#KomorkaSprawy' },
    },
  },
  {
    name: 'rozstrzygnietoO',
    label: 'Rozstrzygnięto',
    type: 'date',
    access: odDostawcy,
    admin: { ...tylkoOdczyt, position: 'sidebar', date: DATA_Z_GODZINA },
  },
  {
    name: 'rozstrzygnal',
    label: 'Rozstrzygnął',
    type: 'relationship',
    relationTo: 'users',
    access: odDostawcy,
    admin: { ...tylkoOdczyt, position: 'sidebar' },
  },
  {
    name: 'notatka',
    label: 'Notatka',
    type: 'textarea',
    maxLength: MAKS_NOTATKI_SPRAWY,
    access: { create: nigdy, read: adminOnlyFieldAccess, update: adminOnlyFieldAccess },
    admin: { description: 'Opcjonalnie: co ustaliłeś. Tylko dla Ciebie, klient jej nie zobaczy.' },
  },
]

export const SprawyPlatnosci: CollectionConfig = {
  slug: 'sprawy-platnosci',
  labels: { singular: 'Płatność do sprawdzenia', plural: 'Płatności do sprawdzenia' },
  typescript: { interface: 'SprawaPlatnosci' },
  access: {
    create: () => false,
    delete: () => false,
    read: adminOnly,
    update: adminOnly,
  },
  admin: {
    group: GRUPY.sprzedaz,
    description:
      'Sprawy płatności online do sprawdzenia: niezgodna kwota, brak potwierdzenia, zwrot, spór, druga wpłata. Sprawdź płatność w panelu operatora, potem zaznacz „Rozstrzygnięta”.',
    defaultColumns: ['zamowienie', 'powod', 'kwotaGrosze', 'zgloszonoO', 'rozstrzygnieta'],
  },
  defaultSort: '-zgloszonoO',
  hooks: { beforeChange: [zapiszRozstrzygniecie] },
  fields: [
    {
      name: 'zamowienie',
      label: 'Zamówienie',
      type: 'relationship',
      relationTo: 'orders',
      required: true,
      index: true,
      access: odDostawcy,
      admin: tylkoOdczyt,
    },
    ...polaOdDostawcy,
    {
      // `zamówienie|powód|id płatności|kwota` — patrz `kluczSprawy`. Unikalny: powtórka zdarzenia
      // nie wejdzie do bazy drugi raz, nawet gdy dwie dostawy sprawdzą „czy już jest” jednocześnie.
      name: 'klucz',
      type: 'text',
      required: true,
      unique: true,
      access: odDostawcy,
      admin: { hidden: true },
    },
    ...polaRozstrzygniecia,
  ],
}
