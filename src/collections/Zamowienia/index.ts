/**
 * Zamówienia — rozszerzenie kolekcji `orders` z `@payloadcms/plugin-ecommerce`.
 *
 * Mapowanie pól wtyczki (zamiast dublowania):
 * - `status` wtyczki (processing/completed/…) → nasze statusy z `@/lib/zamowienie/statusy`;
 * - `amount` + `currency` wtyczki → kwota razem (pozycje + dostawa) i waluta;
 * - `items` wtyczki (product/variant/quantity) → plus migawka: nazwa, kolor, rozmiar, cena z chwili zakupu;
 * - `shippingAddress`, `customer`, `customerEmail`, `transactions`, `accessToken` — bez zmian.
 *
 * Dostęp: zmienia tylko administrator; czyta administrator albo właściciel (zalogowany klient).
 * Gość widzi zamówienie wyłącznie przez `pobierzZamowienie(id, token)`. Zamówienia powstają tylko
 * przez `POST /api/zamowienie` (kod serwera), a zamiast usuwania jest anulowanie — REST nie tworzy
 * ani nie usuwa zamówień nawet dla administratora.
 *
 * W formularzu panelu: stan zmieniają przyciski (endpoint `/api/panel/zamowienia/:id/przejscie`),
 * a stan, migawka pozycji, kwoty, dostawa i dane płatności są tylko do odczytu — także przez REST
 * (`access.update` pól; `status` w PATCH jest pomijany). Edytowalne zostają adres dostawy, dane
 * przesyłki i notatka wewnętrzna.
 */
import type { Field } from 'payload'
import type { CollectionOverride } from '@payloadcms/plugin-ecommerce/types'

import { adminOnlyFieldAccess } from '@/access/adminOnlyFieldAccess'
import { isAdmin } from '@/access/isAdmin'
import { isDocumentOwner } from '@/access/isDocumentOwner'
import {
  ETYKIETY_STATUSU,
  ID_DOSTAWCOW,
  STATUS_POCZATKOWY,
  STATUSY_ZAMOWIENIA,
} from '@/lib/zamowienie/statusy'
import { ETYKIETY_DOSTAWCY } from '@/panel/etykiety'
import { komponentyKwoty } from '@/panel/kwota/pole'
import { filtrSprawListy } from '@/panel/zamowienie/filtrSpraw'
import {
  MAKS_DLUGOSC_PRZESYLKI,
  walidujNumerPrzesylki,
  walidujPolePrzesylki,
} from '@/panel/zamowienie/przesylka'
import { poleZuzyciaFilamentu } from './filament'
import { poleHistorii } from './historia'
import { polaNapisuPozycji } from './polaNapisu'
import { kontrolaStatusu, poZmianieStatusu } from './hooki'
import { polaNiezawodnosci } from './niezawodnosc'
import { poleKoduRabatowego } from './kodRabatowy'
import { poleTerminuWysylki } from './terminWysylki'
import { polaWyjasnien, przywrocenieOplaconego, zablokujPolaZamowienia } from './wyjasnienia'

const tylkoOdczyt = { readOnly: true } as const
/** Kwota w groszach pokazana w złotych (pole kwoty panelu, tylko do odczytu). */
const kwotaTylkoOdczyt = { readOnly: true, components: komponentyKwoty() } as const
const nigdy = () => false
/** Pole zapisywane wyłącznie przez kod serwera (`overrideAccess: true`). */
const bezEdycji = { update: nigdy } as const

/** Pola wtyczki, których nie wolno zmieniać po złożeniu zamówienia. */
const POLA_ZAMROZONE = new Set(['items', 'amount', 'currency', 'customer', 'customerEmail'])

const poleStatusu: Field = {
  name: 'status',
  label: 'Stan',
  type: 'select',
  required: true,
  index: true,
  defaultValue: STATUS_POCZATKOWY,
  interfaceName: 'OrderStatus',
  options: STATUSY_ZAMOWIENIA.map((s) => ({ label: ETYKIETY_STATUSU[s], value: s })),
  // Zwykły zapis (REST, formularz) nie ma warunku na poprzedni stan i ścigałby się z webhookiem
  // płatności. Stan zmienia tylko warunkowy UPDATE: przejście panelu, webhook, porządki.
  access: bezEdycji,
  admin: {
    position: 'sidebar',
    readOnly: true,
    description: 'Stan zmieniasz przyciskami na górze zamówienia.',
    components: { Cell: '@/panel/zamowienie/KomorkaStanu#KomorkaStanu' },
  },
}

const migawkaPozycji: Field[] = [
  { name: 'nazwa', label: 'Nazwa (z chwili zakupu)', type: 'text', admin: tylkoOdczyt },
  {
    type: 'row',
    fields: [
      { name: 'kolor', label: 'Kolor', type: 'text', admin: tylkoOdczyt },
      { name: 'rozmiar', label: 'Rozmiar', type: 'text', admin: tylkoOdczyt },
    ],
  },
  {
    type: 'row',
    fields: [
      {
        name: 'cenaJednostkowa',
        label: 'Cena za sztukę',
        type: 'number',
        admin: kwotaTylkoOdczyt,
      },
      { name: 'wartosc', label: 'Wartość', type: 'number', admin: kwotaTylkoOdczyt },
    ],
  },
]

/** Przechodzi po polach wtyczki: podmienia status, dokłada migawkę do pozycji, zamraża kwoty. */
function przerobPole(pole: Field): Field {
  if ('name' in pole && pole.name === 'status') return poleStatusu
  if (pole.type === 'tabs') {
    return { ...pole, tabs: pole.tabs.map((t) => ({ ...t, fields: t.fields.map(przerobPole) })) }
  }
  if ((pole.type === 'row' || pole.type === 'collapsible') && 'fields' in pole) {
    return { ...pole, fields: pole.fields.map(przerobPole) }
  }
  if ('name' in pole && pole.type !== 'ui' && POLA_ZAMROZONE.has(pole.name)) {
    // Kwota zamówienia w złotych (pole wtyczki pokazywało „zł 105.99”).
    const czyKwota = pole.name === 'amount'
    const zamrozone = {
      ...pole,
      ...(czyKwota ? { label: 'Kwota' } : {}),
      access: { ...pole.access, ...bezEdycji },
      admin: { ...pole.admin, readOnly: true, ...(czyKwota ? kwotaTylkoOdczyt : {}) },
    } as Field
    return zamrozone.type === 'array' && zamrozone.name === 'items'
      ? { ...zamrozone, fields: [...zamrozone.fields, ...migawkaPozycji, ...polaNapisuPozycji] }
      : zamrozone
  }
  if ('name' in pole && pole.name === 'transactions') {
    return { ...pole, admin: { ...pole.admin, readOnly: true } } as Field
  }
  return pole
}

/** Daty w formularzu zamówienia: dzień i godzina zapisane po polsku. */
const DATA_Z_GODZINA = {
  pickerAppearance: 'dayAndTime',
  displayFormat: 'd MMM yyyy, HH:mm',
} as const

const nowePola: Field[] = [
  {
    // Losowy token dostępu gościa do strony potwierdzenia `/zamowienie/<id>?token=…`.
    name: 'accessToken',
    label: 'Token dostępu',
    type: 'text',
    unique: true,
    index: true,
    admin: { hidden: true },
    hooks: {
      beforeValidate: [
        ({ value, operation }) =>
          operation === 'create' || !value ? crypto.randomUUID() : (value as string),
      ],
    },
  },
  {
    name: 'numer',
    label: 'Numer',
    type: 'text',
    unique: true,
    index: true,
    admin: {
      position: 'sidebar',
      readOnly: true,
      description: 'Nadawany automatycznie. Klient wpisuje go w tytule przelewu.',
    },
  },
  {
    name: 'kluczIdempotencji',
    type: 'text',
    unique: true,
    index: true,
    access: { read: adminOnlyFieldAccess, update: nigdy },
    admin: { hidden: true },
  },
  {
    name: 'koszyk',
    label: 'Koszyk',
    type: 'relationship',
    relationTo: 'carts',
    access: { read: adminOnlyFieldAccess, ...bezEdycji },
    admin: { hidden: true },
  },
  {
    type: 'row',
    fields: [
      {
        name: 'kwotaPozycji',
        label: 'Produkty',
        type: 'number',
        access: bezEdycji,
        admin: kwotaTylkoOdczyt,
      },
      {
        name: 'kwotaDostawy',
        label: 'Dostawa',
        type: 'number',
        access: bezEdycji,
        admin: kwotaTylkoOdczyt,
      },
    ],
  },
  {
    name: 'dostawa',
    label: 'Dostawa',
    type: 'group',
    access: bezEdycji,
    fields: [
      {
        type: 'row',
        fields: [
          { name: 'klucz', label: 'Klucz', type: 'text', admin: { hidden: true } },
          {
            name: 'nazwa',
            label: 'Sposób dostawy',
            type: 'text',
            // Nagłówek kolumny listy: „Dostawa” zamiast „Dostawa > Sposób dostawy”.
            admin: {
              ...tylkoOdczyt,
              components: { Label: '@/panel/zamowienie/EtykietaDostawy#EtykietaDostawy' },
            },
          },
          { name: 'cenaGrosze', label: 'Cena dostawy', type: 'number', admin: kwotaTylkoOdczyt },
          { name: 'kodPunktu', label: 'Kod punktu odbioru', type: 'text', admin: tylkoOdczyt },
        ],
      },
    ],
  },
  {
    name: 'przesylka',
    label: 'Przesyłka',
    type: 'group',
    admin: {
      description: 'Uzupełniane przyciskiem „Wysłane”. Numer przesyłki trafia do e-maila klienta.',
    },
    fields: [
      {
        type: 'row',
        fields: [
          {
            name: 'przewoznik',
            label: 'Przewoźnik',
            type: 'text',
            maxLength: MAKS_DLUGOSC_PRZESYLKI,
            validate: walidujPolePrzesylki('Przewoźnik'),
            admin: tylkoOdczyt,
          },
          {
            name: 'numer',
            label: 'Numer przesyłki',
            type: 'text',
            maxLength: MAKS_DLUGOSC_PRZESYLKI,
            validate: walidujNumerPrzesylki,
            admin: tylkoOdczyt,
          },
          {
            name: 'wyslanoO',
            label: 'Wysłano',
            type: 'date',
            index: true,
            access: bezEdycji,
            admin: { ...tylkoOdczyt, date: DATA_Z_GODZINA },
          },
        ],
      },
    ],
  },
  {
    name: 'platnosc',
    label: 'Płatność',
    type: 'group',
    access: bezEdycji,
    fields: [
      {
        type: 'row',
        fields: [
          {
            name: 'dostawca',
            label: 'Sposób płatności',
            type: 'select',
            options: ID_DOSTAWCOW.map((d) => ({ label: ETYKIETY_DOSTAWCY[d], value: d })),
            admin: tylkoOdczyt,
          },
          {
            name: 'idPlatnosci',
            label: 'Numer płatności u operatora',
            type: 'text',
            index: true,
            admin: tylkoOdczyt,
          },
        ],
      },
      {
        type: 'row',
        fields: [
          {
            name: 'potwierdzonoO',
            label: 'Opłacono',
            type: 'date',
            index: true,
            admin: { ...tylkoOdczyt, date: DATA_Z_GODZINA },
          },
          {
            name: 'sposobPotwierdzenia',
            label: 'Kto potwierdził wpłatę',
            type: 'select',
            options: [
              { label: 'Operator płatności (automatycznie)', value: 'webhook' },
              { label: 'Sprzedawca w panelu', value: 'recznie' },
            ],
            admin: tylkoOdczyt,
          },
          {
            name: 'potwierdzil',
            label: 'Konto, które potwierdziło',
            type: 'relationship',
            relationTo: 'users',
            access: { read: adminOnlyFieldAccess },
            admin: tylkoOdczyt,
          },
        ],
      },
    ],
  },
  poleKoduRabatowego,
  {
    name: 'uwagi',
    label: 'Uwagi klienta',
    type: 'textarea',
    access: bezEdycji,
    admin: tylkoOdczyt,
  },
  {
    name: 'zgody',
    label: 'Zgody',
    type: 'group',
    access: bezEdycji,
    fields: [
      {
        type: 'row',
        fields: [
          { name: 'regulamin', label: 'Regulamin', type: 'checkbox', admin: tylkoOdczyt },
          { name: 'marketing', label: 'Informacje handlowe', type: 'checkbox', admin: tylkoOdczyt },
          {
            name: 'dataZgody',
            label: 'Data zgody',
            type: 'date',
            admin: { ...tylkoOdczyt, date: DATA_Z_GODZINA },
          },
        ],
      },
    ],
  },
  poleHistorii,
  poleTerminuWysylki,
]

/** Podsumowanie i przyciski zmiany stanu nad formularzem zamówienia. */
const polePanelu: Field = {
  name: 'panelZamowienia',
  type: 'ui',
  admin: {
    disableListColumn: true,
    components: { Field: '@/panel/zamowienie/PanelZamowienia#PanelZamowienia' },
  },
}

/** Pole bez miejsca w pasku bocznym (także w wierszach i zakładkach) — trafia do sekcji technicznej. */
function bezPaskaBocznego(pole: Field): Field {
  if (pole.type === 'tabs') {
    return {
      ...pole,
      tabs: pole.tabs.map((t) => ({ ...t, fields: t.fields.map(bezPaskaBocznego) })),
    }
  }
  const zPolami =
    (pole.type === 'row' || pole.type === 'collapsible') && 'fields' in pole
      ? { ...pole, fields: pole.fields.map(bezPaskaBocznego) }
      : pole
  if (!zPolami.admin || !('position' in zPolami.admin)) return zPolami
  return { ...zPolami, admin: { ...zPolami.admin, position: undefined } } as Field
}

/**
 * Wszystko poza podsumowaniem: surowe pola zamówienia, zwinięte. Sekcja nie ma nazwy, więc dane
 * w bazie, API i eksporcie CSV wyglądają tak samo jak wcześniej; zmienia się tylko formularz.
 * Pasek boczny jest pusty, więc podsumowanie dostaje całą szerokość.
 */
function daneTechniczne(pola: Field[]): Field {
  return {
    type: 'collapsible',
    label: 'Dane techniczne',
    admin: {
      initCollapsed: true,
      description:
        'Surowe dane zamówienia: to samo co w podsumowaniu wyżej oraz dane dla operatora płatności. Zwykle nie trzeba tu zaglądać.',
    },
    fields: pola.map(bezPaskaBocznego),
  }
}

/** Jedyne pole, które sprzedawca wpisuje ręcznie — stoi tuż pod podsumowaniem. */
const poleNotatki: Field = {
  name: 'notatkaWewnetrzna',
  label: 'Notatka wewnętrzna',
  type: 'textarea',
  maxLength: 2000,
  access: {
    create: adminOnlyFieldAccess,
    read: adminOnlyFieldAccess,
    update: adminOnlyFieldAccess,
  },
  admin: {
    description: 'Tylko dla Ciebie, klient jej nie zobaczy. Po wpisaniu kliknij „Zapisz”.',
  },
}

export const ZamowieniaOverride: CollectionOverride = ({ defaultCollection }) => ({
  ...defaultCollection,
  labels: { singular: 'Zamówienie', plural: 'Zamówienia' },
  access: {
    ...defaultCollection.access,
    create: nigdy,
    delete: nigdy,
    update: isAdmin,
    read: ({ req }) => {
      const admin = isAdmin({ req })
      return admin === true ? true : isDocumentOwner({ req })
    },
  },
  admin: {
    ...defaultCollection.admin,
    group: 'Sprzedaż',
    // Opis listy („Kliknij numer…”) pokazują filtry nad tabelą; opis kolekcji Payload stałby też
    // nad każdym zamówieniem.
    description: undefined,
    useAsTitle: 'numer',
    // Numer, stan i kwota najpierw — na telefonie mieszczą się tylko pierwsze kolumny.
    defaultColumns: [
      'numer',
      'status',
      'amount',
      'createdAt',
      'customerEmail',
      'dostawa.nazwa',
      'platnosc.dostawca',
    ],
    listSearchableFields: ['numer', 'customerEmail'],
    // Skrót „Płatność do sprawdzenia” (`?sprawy=do-sprawdzenia`): warunek przez pole join dokłada
    // serwer, bo okno „Filtry” panelu nie umie odtworzyć go z adresu (`filtrSpraw.ts`).
    baseFilter: filtrSprawListy,
    components: {
      ...defaultCollection.admin?.components,
      beforeListTable: ['@/panel/zamowienie/FiltryZamowien#FiltryZamowien'],
    },
  },
  defaultSort: '-createdAt',
  hooks: {
    ...defaultCollection.hooks,
    beforeChange: [
      ...(defaultCollection.hooks?.beforeChange ?? []),
      przywrocenieOplaconego,
      kontrolaStatusu,
    ],
    afterChange: [...(defaultCollection.hooks?.afterChange ?? []), poZmianieStatusu],
  },
  fields: zablokujPolaZamowienia([
    polePanelu,
    poleNotatki,
    // Wpłata do wyjaśnienia (tylko gdy jest) zostaje na wierzchu: to sprawa do załatwienia.
    ...polaWyjasnien.map(bezPaskaBocznego),
    poleZuzyciaFilamentu,
    ...polaNiezawodnosci.map(bezPaskaBocznego),
    daneTechniczne([...defaultCollection.fields.map(przerobPole), ...nowePola]),
  ]),
})
