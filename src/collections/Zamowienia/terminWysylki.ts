import type { Field } from 'payload'

/**
 * Dzień wysyłki obiecany klientowi przy składaniu zamówienia („Zamów dziś, wyślemy około…”),
 * liczony z kolejki druku (`@/lib/sklep/terminWysylki`). Zapisuje go tylko serwer przy składaniu
 * (`overrideAccess`); w panelu widać go w podsumowaniu zamówienia. Puste = sklep nie liczył
 * terminu z kolejki (pole „Ile rzeczy drukujesz dziennie” było puste).
 */
export const poleTerminuWysylki: Field = {
  name: 'przewidywanaWysylka',
  label: 'Obiecana wysyłka (dzień)',
  type: 'text',
  access: { create: () => false, update: () => false },
  admin: {
    readOnly: true,
    description: 'Dzień w formacie RRRR-MM-DD, który sklep podał klientowi przy zamówieniu.',
  },
}
