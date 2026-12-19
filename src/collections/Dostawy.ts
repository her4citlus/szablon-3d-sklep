import type { CollectionConfig } from 'payload'

import { adminOnly } from '@/access/adminOnly'
import { GRUPY } from '@/panel/etykiety'
import { komponentyKwoty, walidujGrosze } from '@/panel/kwota/pole'
import { hookiOdswiezania } from '@/lib/sklep/odswiezanie'

/** Metody dostawy. Próg darmowej dostawy jest w globalu „Ustawienia sklepu”. */
export const Dostawy: CollectionConfig = {
  slug: 'dostawy',
  access: {
    create: adminOnly,
    delete: adminOnly,
    read: () => true,
    update: adminOnly,
  },
  admin: {
    group: GRUPY.ustawienia,
    description:
      'Sposoby dostawy do wyboru przy zamówieniu. Próg darmowej dostawy jest w Ustawieniach sklepu, zakładka Dostawa.',
    useAsTitle: 'nazwa',
    defaultColumns: ['nazwa', 'cenaGrosze', 'czas', 'wymagaPunktu', 'kolejnosc'],
  },
  labels: { singular: 'Sposób dostawy', plural: 'Dostawy' },
  defaultSort: 'kolejnosc',
  hooks: hookiOdswiezania,
  fields: [
    {
      name: 'klucz',
      label: 'Klucz',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: {
        description:
          'Krótka nazwa techniczna bez spacji, np. „paczkomat”. Nie zmieniaj jej, gdy sklep już przyjmuje zamówienia.',
      },
    },
    { name: 'nazwa', label: 'Nazwa', type: 'text', required: true },
    {
      name: 'cenaGrosze',
      label: 'Cena brutto',
      type: 'number',
      required: true,
      min: 0,
      admin: {
        description: 'Kwota w złotych, np. 16,99. Wpisz 0, jeśli ta dostawa jest bezpłatna.',
        components: komponentyKwoty(),
      },
      validate: walidujGrosze,
    },
    {
      name: 'czas',
      label: 'Czas dostawy',
      type: 'text',
      required: true,
      admin: { description: 'Tekst dla klienta, np. „1–2 dni robocze”.' },
    },
    {
      name: 'miejsce',
      label: 'Miejsce odbioru',
      type: 'text',
      maxLength: 200,
      admin: {
        description:
          'Dla odbioru osobistego: adres albo opis miejsca, np. „Kraków, ul. Długa 1 (pracownia)”. Klient widzi je przy sposobie dostawy. Dla wysyłki zostaw puste.',
      },
    },
    {
      name: 'wymagaPunktu',
      label: 'Klient podaje kod punktu odbioru',
      type: 'checkbox',
      defaultValue: false,
      admin: { description: 'Zaznacz dla paczkomatów i punktów odbioru.' },
    },
    {
      name: 'kolejnosc',
      label: 'Kolejność',
      type: 'number',
      defaultValue: 0,
      admin: { position: 'sidebar', description: 'Mniejsza liczba = wyżej na liście.' },
    },
  ],
}
