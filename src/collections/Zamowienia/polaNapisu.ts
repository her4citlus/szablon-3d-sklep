import type { Field } from 'payload'

import { komponentyKwoty } from '@/panel/kwota/pole'

/**
 * Własny napis w migawce pozycji zamówienia: tekst do wydruku i dopłata za sztukę z chwili zakupu
 * (już wliczona w „Cena za sztukę”). Zapisuje je tylko serwer przy składaniu zamówienia
 * (`@/lib/zamowienie/skladanie`); cała tablica pozycji jest zamrożona (`POLA_ZAMROZONE`).
 */
export const polaNapisuPozycji: Field[] = [
  {
    type: 'row',
    fields: [
      { name: 'napis', label: 'Własny napis', type: 'text', admin: { readOnly: true } },
      {
        name: 'doplataNapisu',
        label: 'Dopłata za napis (za sztukę)',
        type: 'number',
        admin: { readOnly: true, components: komponentyKwoty() },
      },
    ],
  },
]
