import type { Access, CollectionAfterChangeHook, Field, Where } from 'payload'
import type { CollectionOverride } from '@payloadcms/plugin-ecommerce/types'

import { checkRole } from '@/access/utilities'
import type { User } from '@/payload-types'
import { bezLimituMagazynu } from '@/collections/Products/bezLimituMagazynu'
import { cenaWZlotych } from '@/collections/Products/cenaWZlotych'
import { hookiOdswiezania } from '@/lib/sklep/odswiezanie'
import { utworzSlug } from '@/lib/sklep/slug'
import { WZOR_HEX } from '@/lib/sklep/stale'
import { GRUPY } from '@/panel/etykiety'
import { szkiceZeSprawdzaniem } from '@/panel/katalog/szkice'
import { komponentyKwoty, walidujGrosze } from '@/panel/kwota/pole'

import { przeliczWarianty, ustawCeneWariantu } from './ceny'
import { polaSzpul, znacznikPoZmianieStanu } from './szpule'

/** Po zmianie dopłaty opcji (np. rozmiaru) przelicza warianty, które jej używają. */
const przeliczPoZmianieDoplaty: CollectionAfterChangeHook = async ({ doc, previousDoc, req }) => {
  if (doc?.doplataGrosze !== previousDoc?.doplataGrosze && !req.context?.pominPrzeliczanieCen) {
    await przeliczWarianty(req, { options: { in: [doc.id] } })
  }
  return doc
}

/** Cena wariantu w złotych, tylko do odczytu — liczy ją `ustawCeneWariantu`. */
const tylkoDoOdczytu = cenaWZlotych({
  tylkoOdczyt: true,
  opis: 'Liczona automatycznie: cena bazowa produktu + dopłata rozmiaru. Tę cenę płaci klient za ten wariant.',
})

/**
 * Odczyt wariantów (A-08): administrator — wszystkie; pozostali — tylko opublikowane warianty
 * opublikowanych produktów (szkic produktu nie wycieka przez `/api/variants`).
 */
const odczytWariantow: Access = ({ req }) => {
  if (req.user && checkRole(['admin'], req.user as User)) return true
  const opublikowane: Where[] = [
    { _status: { equals: 'published' } },
    { 'product._status': { equals: 'published' } },
  ]
  return { and: opublikowane }
}

export const WariantyOverride: CollectionOverride = ({ defaultCollection }) => ({
  ...defaultCollection,
  labels: { singular: 'Wariant', plural: 'Warianty' },
  access: { ...defaultCollection.access, read: odczytWariantow },
  // Obronę pól kwoty (`odrzucKwotyTekstem`) podpina `kwotyTylkoLiczba` w `payload.config.ts`.
  hooks: {
    ...defaultCollection.hooks,
    beforeChange: [...(defaultCollection.hooks?.beforeChange ?? []), ustawCeneWariantu],
    afterChange: [...(defaultCollection.hooks?.afterChange ?? []), ...hookiOdswiezania.afterChange],
    afterDelete: [...(defaultCollection.hooks?.afterDelete ?? []), ...hookiOdswiezania.afterDelete],
  },
  versions: szkiceZeSprawdzaniem(defaultCollection.versions),
  fields: defaultCollection.fields
    .map(bezLimituMagazynu)
    .map(tylkoDoOdczytu)
    .map(poPolsku(POLA_WARIANTU)),
})

type EtykietaPola = { label: string; opis?: string }

/** Pola wtyczki mają angielskie nazwy i opisy; sprzedawca widzi polskie. */
const poPolsku =
  (etykiety: Record<string, EtykietaPola>) =>
  (pole: Field): Field => {
    const etykieta = 'name' in pole ? etykiety[pole.name] : undefined
    if (!etykieta) return pole
    const admin = pole.admin as { description?: unknown } | undefined
    return {
      ...pole,
      label: etykieta.label,
      admin: { ...admin, description: etykieta.opis ?? admin?.description },
    } as Field
  }

const POLA_WARIANTU: Record<string, EtykietaPola> = {
  title: {
    label: 'Nazwa wariantu',
    opis: 'Widzisz ją tylko Ty, w panelu. Sklep wpisuje ją sam przy zapisie: nazwa produktu — kolor — rozmiar.',
  },
  product: { label: 'Produkt' },
  options: {
    label: 'Kolor i rozmiar',
    opis: 'Wybierz kolor filamentu (i rozmiar, jeśli produkt go ma).',
  },
}

const POLA_OPCJI: Record<string, EtykietaPola> = {
  label: {
    label: 'Nazwa',
    opis: 'Tak klient widzi kolor lub rozmiar, np. „Musztarda” albo „24 cm”.',
  },
  variantType: { label: 'Rodzaj' },
  value: {
    label: 'Klucz w adresie',
    opis: 'Krótka nazwa w linku do koloru (np. „musztarda”). Wypełnia się sama z nazwy; po publikacji jej nie zmieniaj, bo stare linki przestaną działać.',
  },
}

const POLA_TYPU: Record<string, EtykietaPola> = {
  label: { label: 'Nazwa', opis: 'Nagłówek wyboru na stronie produktu, np. „Kolor filamentu”.' },
  name: {
    label: 'Klucz',
    opis: 'Sklep rozpoznaje po nim typ: „kolor” albo „rozmiar”. Nie zmieniaj.',
  },
  options: { label: 'Opcje tego typu' },
}

/** Pusty klucz opcji wypełnia się z nazwy (wtyczka wymaga wartości, a sprzedawca nie musi jej znać). */
const kluczZNazwy = (pole: Field): Field =>
  'name' in pole && pole.name === 'value' && pole.type === 'text'
    ? {
        ...pole,
        hooks: {
          ...pole.hooks,
          beforeValidate: [
            ...(pole.hooks?.beforeValidate ?? []),
            ({ value, siblingData }) => value || utworzSlug(siblingData?.label) || value,
          ],
        },
      }
    : pole

/** Opcje wariantów: kolor filamentu ma hex i materiał, rozmiar ma dopłatę. */
export const OpcjeWariantowOverride: CollectionOverride = ({ defaultCollection }) => ({
  ...defaultCollection,
  labels: { singular: 'Kolor lub rozmiar', plural: 'Filamenty i rozmiary' },
  admin: {
    ...defaultCollection.admin,
    group: GRUPY.katalog,
    description:
      'Kolory filamentu i rozmiary, z których składasz warianty produktów. Tu oznaczysz kolor jako „chwilowo brak”.',
    useAsTitle: 'label',
    defaultColumns: ['label', 'variantType', 'hex', 'material', 'chwilowoBrak', 'doplataGrosze'],
    listSearchableFields: ['label'],
  },
  hooks: {
    ...defaultCollection.hooks,
    beforeChange: [...(defaultCollection.hooks?.beforeChange ?? []), znacznikPoZmianieStanu],
    afterChange: [
      ...(defaultCollection.hooks?.afterChange ?? []),
      przeliczPoZmianieDoplaty,
      ...hookiOdswiezania.afterChange,
    ],
    afterDelete: [...(defaultCollection.hooks?.afterDelete ?? []), ...hookiOdswiezania.afterDelete],
  },
  fields: [
    ...defaultCollection.fields.map(poPolsku(POLA_OPCJI)).map(kluczZNazwy),
    {
      name: 'hex',
      label: 'Kolor (hex)',
      type: 'text',
      admin: {
        description: 'Tylko dla koloru filamentu, np. #D9653B.',
        components: { Cell: '@/panel/katalog/KomorkiFilamentu#KomorkaKoloru' },
      },
      validate: (wartosc: string | null | undefined) =>
        !wartosc || WZOR_HEX.test(wartosc) ? true : 'Podaj kolor w formacie #RRGGBB.',
    },
    {
      name: 'material',
      label: 'Materiał',
      type: 'text',
      admin: {
        description: 'Tylko dla koloru filamentu, np. „PLA mat”.',
        components: { Cell: '@/panel/katalog/KomorkiFilamentu#KomorkaOpcjonalna' },
      },
    },
    {
      name: 'chwilowoBrak',
      label: 'Dostępność',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        position: 'sidebar',
        components: { Cell: '@/panel/katalog/KomorkiFilamentu#KomorkaDostepnosci' },
        description:
          'Zaznacz, gdy skończył się filament w tym kolorze. Klient zobaczy kolor jako niedostępny i nie zamówi go, dopóki nie odznaczysz.',
      },
    },
    {
      name: 'doplataGrosze',
      label: 'Dopłata',
      type: 'number',
      min: 0,
      validate: walidujGrosze,
      admin: {
        description:
          'Tylko dla rozmiaru. Kwota w złotych, np. 30,00 — dodawana do ceny bazowej produktu. Dla koloru zostaw puste.',
        components: komponentyKwoty('@/panel/katalog/KomorkiFilamentu#KomorkaDoplaty'),
      },
    },
    ...polaSzpul,
  ],
})

export const TypyWariantowOverride: CollectionOverride = ({ defaultCollection }) => ({
  ...defaultCollection,
  labels: { singular: 'Typ wariantu', plural: 'Typy wariantów' },
  admin: {
    ...defaultCollection.admin,
    group: GRUPY.katalog,
    description:
      'Dwa typy, na których opiera się sklep: kolor filamentu i rozmiar. Zwykle nie trzeba tu nic zmieniać.',
  },
  hooks: {
    ...defaultCollection.hooks,
    afterChange: [...(defaultCollection.hooks?.afterChange ?? []), ...hookiOdswiezania.afterChange],
  },
  fields: defaultCollection.fields.map(poPolsku(POLA_TYPU)),
})
