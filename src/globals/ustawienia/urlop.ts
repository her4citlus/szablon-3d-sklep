import type { Condition, Tab } from 'payload'

import { MAKS_DLUGOSC_KOMUNIKATU_URLOPU } from '@/lib/sklep/urlop'

/** Pozostałe pola są potrzebne tylko przy włączonej przerwie. */
const gdyPrzerwa: Condition = (_dane, rodzenstwo) => Boolean(rodzenstwo?.wlaczony)

/**
 * Zakładka „Przerwa” w Ustawieniach sklepu: tryb urlopu. Dane są publiczne (pasek na każdej
 * stronie witryny); regułę „czy przerwa trwa” ma `src/lib/sklep/urlop.ts`.
 */
export const zakladkaUrlop: Tab = {
  label: 'Przerwa',
  fields: [
    {
      name: 'urlop',
      label: 'Przerwa (urlop)',
      type: 'group',
      admin: {
        description:
          'Na czas wyjazdu albo przerwy w druku. Klient zobaczy na górze każdej strony pasek z komunikatem i datą powrotu. W dniu powrotu przerwa wyłączy się sama.',
      },
      fields: [
        {
          name: 'wlaczony',
          label: 'Mam przerwę (urlop)',
          type: 'checkbox',
          defaultValue: false,
        },
        {
          type: 'row',
          fields: [
            {
              name: 'dataPowrotu',
              label: 'Data powrotu',
              type: 'date',
              admin: {
                condition: gdyPrzerwa,
                date: { pickerAppearance: 'dayOnly' },
                description:
                  'Pierwszy dzień, w którym znów działasz. Puste pole = przerwa do wyłączenia przełącznika.',
              },
            },
            {
              name: 'komunikat',
              label: 'Krótki komunikat',
              type: 'text',
              maxLength: MAKS_DLUGOSC_KOMUNIKATU_URLOPU,
              admin: {
                condition: gdyPrzerwa,
                placeholder: 'Mamy przerwę w pracowni.',
                description: 'Jedno zdanie, np. „Jestem na urlopie, drukarki odpoczywają”.',
              },
            },
          ],
        },
        {
          name: 'wstrzymajZamowienia',
          label: 'Na czas przerwy nie przyjmuj zamówień',
          type: 'checkbox',
          defaultValue: false,
          admin: {
            condition: gdyPrzerwa,
            description:
              'Klient może dalej oglądać rzeczy i dodawać je do koszyka, ale zamówienia nie złoży. Bez zaznaczenia zamówienia wpadają jak zwykle, a pasek tylko uprzedza o dłuższym czasie realizacji.',
          },
        },
      ],
    },
  ],
}
