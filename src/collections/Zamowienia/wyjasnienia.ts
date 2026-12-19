/**
 * Zamówienia: pola i reguły z audytu (A-06, A-11, A-14). Osobny plik, żeby `./index.ts` zmienił się
 * tylko w dwóch liniach (lista pól i lista hooków).
 *
 * - `polaWyjasnien` — trwałe znaczniki zapisywane wyłącznie przez serwer (tylko do odczytu, także dla
 *   administratora): `wplataDoWyjasnienia` (A-06: pieniądze przyszły po anulowaniu) i
 *   `anulowanoAutomatycznieO` (A-11: nieopłacony przelew anulowany po terminie);
 * - `zablokujPolaZamowienia` — kwoty, pozycje-migawki, dostawa i dane płatności niezmienialne przez
 *   API po utworzeniu (A-14). Zmienia je tylko kod serwera (`overrideAccess: true`) i hooki;
 * - `przywrocenieOplaconego` — administrator może przywrócić `anulowane → oplacone` tylko wtedy, gdy
 *   zamówienie ma znacznik wpłaty po anulowaniu albo automatycznego anulowania.
 */
import {
  ValidationError,
  type CollectionBeforeChangeHook,
  type Field,
  type FieldAccess,
} from 'payload'

import { adminOnlyFieldAccess } from '@/access/adminOnlyFieldAccess'
import { czyMoznaPrzywrocic } from '@/lib/zamowienie/statusy'
import { komponentyKwoty } from '@/panel/kwota/pole'
import { KONTEKST_ZMIANA_SYSTEMOWA } from './hooki'

const nigdy: FieldAccess = () => false
const tylkoSerwer = { create: nigdy, update: nigdy, read: adminOnlyFieldAccess }
const tylkoOdczyt = { readOnly: true } as const

export const polaWyjasnien: Field[] = [
  {
    name: 'wplataDoWyjasnienia',
    label: 'Wpłata do wyjaśnienia',
    type: 'group',
    access: tylkoSerwer,
    admin: {
      description:
        'Pieniądze wpłynęły po anulowaniu zamówienia. Zwróć je klientowi u dostawcy płatności albo zmień status na „Opłacone”, jeśli realizujesz zamówienie.',
      condition: (dane) => Boolean(dane?.wplataDoWyjasnienia?.otrzymanoO),
    },
    fields: [
      {
        type: 'row',
        fields: [
          {
            name: 'kwotaGrosze',
            label: 'Kwota',
            type: 'number',
            admin: { ...tylkoOdczyt, components: komponentyKwoty() },
          },
          { name: 'waluta', label: 'Waluta', type: 'text', admin: tylkoOdczyt },
          {
            name: 'otrzymanoO',
            label: 'Otrzymano',
            type: 'date',
            admin: { ...tylkoOdczyt, date: { pickerAppearance: 'dayAndTime' } },
          },
        ],
      },
      {
        type: 'row',
        fields: [
          { name: 'dostawca', label: 'Dostawca', type: 'text', admin: tylkoOdczyt },
          { name: 'idPlatnosci', label: 'Id płatności', type: 'text', admin: tylkoOdczyt },
        ],
      },
    ],
  },
  {
    name: 'anulowanoAutomatycznieO',
    label: 'Anulowano automatycznie (brak wpłaty)',
    type: 'date',
    access: tylkoSerwer,
    admin: {
      ...tylkoOdczyt,
      position: 'sidebar',
      date: { pickerAppearance: 'dayAndTime' },
      condition: (dane) => Boolean(dane?.anulowanoAutomatycznieO),
    },
  },
]

/** Pola zamówienia, których nie da się zmienić przez API po utworzeniu (A-14). */
export const POLA_NIEZMIENNE_ZAMOWIENIA = new Set([
  'amount',
  'currency',
  'items',
  'kwotaPozycji',
  'kwotaDostawy',
  'dostawa',
  'platnosc',
  'transactions',
  'koszyk',
  'accessToken',
  'numer',
  'zgody',
])

/** Pola transakcji niezmienialne przez API po utworzeniu (A-14). */
export const POLA_NIEZMIENNE_TRANSAKCJI = new Set([
  'amount',
  'currency',
  'items',
  'status',
  'order',
  'cart',
  'customer',
  'customerEmail',
  'paymentMethod',
  'dostawca',
  'idPlatnosci',
  'adresPlatnosci',
  'kluczIdempotencji',
])

/**
 * Ustawia `access.update = false` na wskazanych polach (szuka także w wierszach, zakładkach
 * i sekcjach). Lokalne API z `overrideAccess: true` dalej może je zmieniać.
 */
export function zablokujPoUtworzeniu(pola: Field[], nazwy: ReadonlySet<string>): Field[] {
  return pola.map((pole): Field => {
    if ('name' in pole && nazwy.has(pole.name) && pole.type !== 'ui') {
      const dostep = 'access' in pole ? (pole.access ?? {}) : {}
      return { ...pole, access: { ...dostep, update: nigdy } } as Field
    }
    if (pole.type === 'tabs') {
      return {
        ...pole,
        tabs: pole.tabs.map((t) => ({ ...t, fields: zablokujPoUtworzeniu(t.fields, nazwy) })),
      }
    }
    if ((pole.type === 'row' || pole.type === 'collapsible') && 'fields' in pole) {
      return { ...pole, fields: zablokujPoUtworzeniu(pole.fields, nazwy) }
    }
    return pole
  })
}

export const zablokujPolaZamowienia = (pola: Field[]): Field[] =>
  zablokujPoUtworzeniu(pola, POLA_NIEZMIENNE_ZAMOWIENIA)

/**
 * Przywrócenie `anulowane → oplacone` tylko z odnotowaną wpłatą albo po automatycznym anulowaniu.
 * Skutki (transakcje wygasłe lub nieudane → `succeeded`, e-mail do klienta) wykonuje wspólne
 * `poOplaceniu` z opcją `zAnulowanego` — tak samo dla zapisu przez API i przycisku w panelu.
 */
export const przywrocenieOplaconego: CollectionBeforeChangeHook = ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (operation !== 'update' || req.context?.[KONTEKST_ZMIANA_SYSTEMOWA] === true) return data
  if (originalDoc?.status !== 'anulowane' || data?.status !== 'oplacone') return data
  if (czyMoznaPrzywrocic(originalDoc ?? {})) return data
  throw new ValidationError({
    collection: 'orders',
    errors: [
      {
        path: 'status',
        message:
          'Anulowane zamówienie można przywrócić do „Opłacone” tylko wtedy, gdy odnotowano wpłatę po anulowaniu albo zostało anulowane automatycznie.',
      },
    ],
    req,
  })
}
