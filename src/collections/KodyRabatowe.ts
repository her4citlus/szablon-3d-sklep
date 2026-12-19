/**
 * Kody na darmową dostawę (np. dla członków serwera na Discordzie). Zasady oceny kodu:
 * `@/lib/kody/zasady`; zajęcie i zwolnienie użycia: `@/lib/kody/uzycie`.
 *
 * Dostęp: wyłącznie administrator — także odczyt (lista kodów to tajemnica sprzedawcy). Klient
 * sprawdza kod tylko przez `POST /api/kod-rabatowy`, który odpowiada „działa / nie działa”.
 * Licznik użyć zmienia wyłącznie kod serwera (warunkowy UPDATE), nigdy formularz ani REST.
 */
import type { CollectionConfig, FieldAccess } from 'payload'

import { adminOnly } from '@/access/adminOnly'
import { WZOR_KODU, normalizujKod } from '@/lib/kody/zasady'
import { GRUPY } from '@/panel/etykiety'
import { komorkaPusta } from '@/panel/komorkaPusta'
import { komponentyKwoty, walidujGrosze } from '@/panel/kwota/pole'

const nigdy: FieldAccess = () => false

/** Format wyświetlania dodaje `datyPoPolsku` (src/panel/daty.ts). */
const DATA_Z_GODZINA = { pickerAppearance: 'dayAndTime' } as const

export const KodyRabatowe: CollectionConfig = {
  slug: 'kody-rabatowe',
  typescript: { interface: 'KodRabatowy' },
  // Bez blokady edycji: inaczej nowa kolekcja dopisuje kolumnę z kluczem obcym do wspólnej tabeli
  // blokad, a drizzle-kit na SQLite przy kolejnym `baza:aktualizuj` przebudowuje ją z błędem
  // („index … already exists”) w sklepie zaktualizowanym ze starszej wersji.
  lockDocuments: false,
  access: {
    create: adminOnly,
    delete: adminOnly,
    read: adminOnly,
    update: adminOnly,
  },
  admin: {
    group: GRUPY.sprzedaz,
    useAsTitle: 'kod',
    defaultColumns: ['kod', 'aktywny', 'uzycia', 'limitUzyc', 'waznyDo', 'opis'],
    description:
      'Kody na darmową dostawę, np. dla członków serwera na Discordzie. Kod zeruje tylko koszt dostawy. Kodów obniżających ceny produktów sklep celowo nie ma: przy każdej obniżce ceny trzeba by pokazywać najniższą cenę z ostatnich 30 dni.',
  },
  labels: { singular: 'Kod rabatowy', plural: 'Kody rabatowe' },
  defaultSort: '-createdAt',
  fields: [
    {
      name: 'kod',
      label: 'Kod',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: {
        description:
          'Wielkie litery i cyfry, 4–20 znaków, np. DISCORD2026. Klient może wpisać go małymi literami.',
      },
      hooks: { beforeValidate: [({ value }) => normalizujKod(value) || value] },
      validate: (wartosc: unknown) =>
        typeof wartosc === 'string' && WZOR_KODU.test(wartosc)
          ? true
          : 'Kod to 4–20 znaków: wielkie litery bez polskich znaków i cyfry.',
    },
    {
      name: 'opis',
      label: 'Opis dla Ciebie',
      type: 'textarea',
      maxLength: 500,
      admin: { description: 'Komu i po co dałeś kod. Klient go nie zobaczy.' },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'waznyOd',
          label: 'Ważny od',
          type: 'date',
          admin: {
            date: DATA_Z_GODZINA,
            description: 'Puste = od razu.',
            components: { Cell: komorkaPusta('od razu') },
          },
        },
        {
          name: 'waznyDo',
          label: 'Ważny do',
          type: 'date',
          admin: {
            date: DATA_Z_GODZINA,
            description: 'Puste = bez końca.',
            components: { Cell: komorkaPusta('bez końca') },
          },
          validate: (wartosc: unknown, { siblingData }: { siblingData: { waznyOd?: unknown } }) => {
            if (!wartosc || !siblingData?.waznyOd) return true
            return new Date(String(wartosc)) > new Date(String(siblingData.waznyOd))
              ? true
              : 'Koniec ważności musi być później niż początek.'
          },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'limitUzyc',
          label: 'Limit użyć',
          type: 'number',
          min: 1,
          admin: {
            step: 1,
            description: 'Ile zamówień może użyć kodu. Puste = bez limitu.',
            components: { Cell: komorkaPusta('bez limitu') },
          },
          validate: (wartosc: unknown) =>
            wartosc == null || (Number.isInteger(wartosc) && (wartosc as number) >= 1)
              ? true
              : 'Limit to liczba całkowita od 1 albo puste pole.',
        },
        {
          name: 'uzycia',
          label: 'Użyto',
          type: 'number',
          defaultValue: 0,
          // Licznik prowadzi sklep: +1 przy zamówieniu, −1 po anulowaniu nieopłaconego.
          access: { update: nigdy },
          hooks: { beforeChange: [({ operation, value }) => (operation === 'create' ? 0 : value)] },
          admin: {
            readOnly: true,
            description: 'Liczy sklep. Anulowane nieopłacone zamówienie oddaje użycie.',
          },
        },
      ],
    },
    {
      name: 'minimalnaWartoscGrosze',
      label: 'Minimalna wartość produktów',
      type: 'number',
      min: 0,
      admin: {
        description: 'Kwota w złotych, np. 80,00. Puste = kod działa przy każdym koszyku.',
        components: komponentyKwoty(),
      },
      validate: walidujGrosze,
    },
    {
      name: 'dostawy',
      label: 'Tylko dla tych sposobów dostawy',
      type: 'relationship',
      relationTo: 'dostawy',
      hasMany: true,
      admin: { description: 'Puste = kod działa przy każdej dostawie.' },
    },
    {
      name: 'aktywny',
      label: 'Kod działa',
      type: 'checkbox',
      defaultValue: true,
      admin: {
        position: 'sidebar',
        description: 'Odznacz, żeby od razu wyłączyć kod bez usuwania.',
      },
    },
  ],
}
