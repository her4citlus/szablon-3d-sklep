import type { Field } from 'payload'

import {
  DOMYSLNA_ETYKIETA_NAPISU,
  DOMYSLNY_LIMIT_NAPISU,
  MAKS_LIMIT_NAPISU,
  MIN_LIMIT_NAPISU,
} from '@/lib/sklep/napis'
import { komponentyKwoty, walidujGrosze } from '@/panel/kwota/pole'

/** Pozostałe pola grupy pokazujemy dopiero po włączeniu napisu. */
const gdyWlaczony = (_: unknown, rodzenstwo: { wlaczony?: boolean } | undefined) =>
  Boolean(rodzenstwo?.wlaczony)

/**
 * Grupa „Własny napis” (zakładka „Druk 3D”): klient wpisuje tekst do wydruku, np. imię na breloku.
 * Odczyt i reguły: `@/lib/sklep/napis` (`ustawieniaNapisu`, `sprawdzNapis`).
 */
export const poleNapisu: Field = {
  name: 'wlasnyNapis',
  label: 'Własny napis',
  type: 'group',
  admin: {
    description:
      'Klient może wpisać własny tekst do wydruku, np. imię na breloku. Napis zobaczysz w zamówieniu, w e-mailu i w kolejce druku.',
  },
  fields: [
    {
      name: 'wlaczony',
      label: 'Klient może podać napis',
      type: 'checkbox',
      defaultValue: false,
    },
    {
      type: 'row',
      fields: [
        {
          name: 'etykieta',
          label: 'Nazwa pola dla klienta',
          type: 'text',
          maxLength: 60,
          defaultValue: DOMYSLNA_ETYKIETA_NAPISU,
          admin: {
            condition: gdyWlaczony,
            description: 'Napis nad polem na stronie produktu, np. „Imię na breloku”.',
          },
        },
        {
          name: 'limitZnakow',
          label: 'Najwięcej znaków',
          type: 'number',
          min: MIN_LIMIT_NAPISU,
          max: MAKS_LIMIT_NAPISU,
          defaultValue: DOMYSLNY_LIMIT_NAPISU,
          admin: {
            condition: gdyWlaczony,
            step: 1,
            description: `Ile liter, cyfr i spacji zmieści się na wydruku (od ${MIN_LIMIT_NAPISU} do ${MAKS_LIMIT_NAPISU}).`,
          },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'doplataGrosze',
          label: 'Dopłata za napis',
          type: 'number',
          min: 0,
          validate: walidujGrosze,
          admin: {
            condition: gdyWlaczony,
            description:
              'Kwota w złotych za każdą sztukę z napisem, np. 5,00. Puste albo 0 = bez dopłaty.',
            components: komponentyKwoty(),
          },
        },
        {
          name: 'wymagany',
          label: 'Napis wymagany',
          type: 'checkbox',
          defaultValue: false,
          admin: {
            condition: gdyWlaczony,
            description: 'Zaznacz, gdy bez napisu produktu nie da się zamówić.',
          },
        },
      ],
    },
  ],
}
