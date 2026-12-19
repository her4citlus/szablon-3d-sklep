/**
 * Znacznik zużycia filamentu w zamówieniu (stan szpul, `src/lib/szpule/`). Osobny plik, żeby
 * `./index.ts` zmienił się tylko w jednej linii listy pól.
 *
 * Zapisuje go wyłącznie serwer (warunkowy UPDATE w `src/lib/szpule/odejmowanie.ts`): data jest
 * jednocześnie blokadą — filament odejmuje się raz na zamówienie, także przy powtórnym „W druku”
 * po przywróceniu anulowanego zamówienia. Klient go nie widzi.
 */
import type { Field, FieldAccess } from 'payload'

import { adminOnlyFieldAccess } from '@/access/adminOnlyFieldAccess'

const nigdy: FieldAccess = () => false
const tylkoOdczyt = { readOnly: true } as const

export const poleZuzyciaFilamentu: Field = {
  name: 'zuzycieFilamentu',
  label: 'Filament odjęty ze stanu szpul',
  type: 'group',
  access: { create: nigdy, read: adminOnlyFieldAccess, update: nigdy },
  admin: {
    condition: (dane) => Boolean(dane?.zuzycieFilamentu?.odjetoO),
    description:
      'Sklep odjął filament od stanu kolorów, gdy oznaczyłeś zamówienie „W druku” (raz na zamówienie). Anulowanie po rozpoczęciu druku nie oddaje filamentu — wydruk już go zużył. Jeśli jednak nic nie wydrukowałeś, popraw stan koloru ręcznie w „Filamenty i rozmiary”.',
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'odjetoO',
          label: 'Odjęto',
          type: 'date',
          admin: { ...tylkoOdczyt, date: { pickerAppearance: 'dayAndTime' } },
        },
        { name: 'szczegoly', label: 'Ile i z jakich kolorów', type: 'text', admin: tylkoOdczyt },
      ],
    },
  ],
}
