/**
 * Kod na darmową dostawę zapisany w zamówieniu: kod, o ile zmalał koszt dostawy, id kodu
 * w panelu i znacznik „użycie zajęte” (do zwolnienia przy anulowaniu, `@/lib/kody/uzycie`).
 * Zapisuje je wyłącznie serwer przy składaniu zamówienia (`overrideAccess: true`).
 */
import type { Field, FieldAccess } from 'payload'

import { adminOnlyFieldAccess } from '@/access/adminOnlyFieldAccess'
import { komponentyKwoty } from '@/panel/kwota/pole'

const nigdy: FieldAccess = () => false
const tylkoOdczyt = { readOnly: true } as const

export const poleKoduRabatowego: Field = {
  name: 'kodRabatowy',
  label: 'Kod na darmową dostawę',
  type: 'group',
  access: { create: nigdy, update: nigdy },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'kod', label: 'Kod', type: 'text', index: true, admin: tylkoOdczyt },
        {
          name: 'ulgaGrosze',
          label: 'Ulga na dostawie',
          type: 'number',
          admin: { ...tylkoOdczyt, components: komponentyKwoty() },
        },
      ],
    },
    {
      // Zwykła liczba, nie relacja: kolumna z kluczem obcym zmusiłaby SQLite do przebudowy tabeli
      // zamówień przy `baza:aktualizuj` w działającym sklepie. Kod usunięty z panelu — id bez celu.
      name: 'kodId',
      type: 'number',
      access: { read: adminOnlyFieldAccess },
      admin: { hidden: true },
    },
    {
      name: 'uzycieZajete',
      type: 'checkbox',
      defaultValue: false,
      access: { read: adminOnlyFieldAccess },
      admin: { hidden: true },
    },
  ],
}
