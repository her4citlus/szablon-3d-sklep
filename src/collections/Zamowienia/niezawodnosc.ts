/**
 * Zamówienia: znaczniki niezawodności płatności. Osobny plik, żeby `./index.ts` zmienił się tylko
 * w jednej linii (lista pól). Wszystkie pola zapisuje wyłącznie serwer (`overrideAccess: true`),
 * czyta tylko administrator.
 *
 * - `sprawyPlatnosci` — sprawy płatności online do sprawdzenia przez sprzedawcę (każda osobnym
 *   wpisem w kolekcji `sprawy-platnosci`, `src/platnosci/doWyjasnienia.ts`): kwota lub waluta od
 *   dostawcy niezgodna z zamówieniem, zamówienie czeka na płatność dłużej niż dobę, a stanu
 *   u dostawcy nie da się potwierdzić, zwrot, nieudany zwrot, spór, druga wpłata po ręcznym
 *   opłaceniu (`src/platnosci/sprawyPoPlatnosci.ts`). Pole wirtualne (join), bez kolumny w `orders`.
 *   Sprawa niczego nie odblokowuje — opłacić może tylko webhook dostawcy albo sprzedawca w panelu;
 * - `skutkiOplaceniaO` — kiedy wykonano wszystkie skutki opłacenia (szczegóły płatności, transakcje
 *   „succeeded”, e-mail do klienta). Pusty przy stanie „Opłacone” znaczy: skutki niedokończone —
 *   powtórzony webhook dostawcy je dokańcza;
 * - `emailOplaceniaO` — kiedy wysłano e-mail „płatność przyjęta”. Zajmowany jednym warunkowym
 *   UPDATE przed wysyłką, więc e-mail wychodzi najwyżej raz (zwalniany tylko po błędzie wysyłki).
 */
import type { Field, FieldAccess } from 'payload'

import { adminOnlyFieldAccess } from '@/access/adminOnlyFieldAccess'

const nigdy: FieldAccess = () => false
const tylkoSerwer = { create: nigdy, update: nigdy, read: adminOnlyFieldAccess }

export const POWODY_DO_WYJASNIENIA = [
  'kwota-niezgodna',
  'brak-potwierdzenia',
  'oplacona-u-dostawcy',
  'zwrot',
  'zwrot-nieudany',
  'spor',
  'druga-wplata',
] as const
export type PowodDoWyjasnienia = (typeof POWODY_DO_WYJASNIENIA)[number]

export const ETYKIETY_POWODU: Record<PowodDoWyjasnienia, string> = {
  'kwota-niezgodna': 'Dostawca potwierdził inną kwotę lub walutę niż w zamówieniu',
  'brak-potwierdzenia': 'Brak potwierdzenia od dostawcy płatności ponad dobę po złożeniu',
  'oplacona-u-dostawcy': 'Dostawca pokazuje płatność jako opłaconą, ale potwierdzenie nie dotarło',
  zwrot: 'Dostawca zwrócił klientowi płatność (całą albo część)',
  'zwrot-nieudany': 'Zwrot nie dotarł do klienta — pieniądze wróciły na saldo u dostawcy',
  spor: 'Klient zakwestionował płatność w banku (spór) — sprawdź termin na dowody',
  'druga-wplata': 'Dostawca potwierdził płatność zamówienia opłaconego wcześniej ręcznie',
}

export const polaNiezawodnosci: Field[] = [
  {
    // Sprawy z kolekcji `sprawy-platnosci` (`src/collections/SprawyPlatnosci.ts`), od najstarszej.
    // Pole wirtualne (bez kolumny); czyta i filtruje po nim tylko administrator.
    name: 'sprawyPlatnosci',
    label: 'Płatność do sprawdzenia',
    type: 'join',
    collection: 'sprawy-platnosci',
    on: 'zamowienie',
    defaultSort: 'zgloszonoO',
    defaultLimit: 50,
    access: { read: adminOnlyFieldAccess },
    admin: {
      allowCreate: false,
      defaultColumns: ['powod', 'kwotaGrosze', 'zgloszonoO', 'idPlatnosci', 'rozstrzygnieta'],
      description:
        'Sprawy płatności do sprawdzenia; stan zamówienia nie zmienił się sam. Sprawdź płatność w panelu operatora: przy braku potwierdzenia — jeśli pieniądze są, oznacz zamówienie jako opłacone, jeśli nie, anuluj je; przy zwrocie, sporze albo drugiej wpłacie postępuj według e-maila ze sklepu. Potem kliknij sprawę i zaznacz „Rozstrzygnięta”.',
      condition: (dane) => (dane?.sprawyPlatnosci?.docs?.length ?? 0) > 0,
    },
  },
  {
    name: 'skutkiOplaceniaO',
    label: 'Skutki opłacenia wykonane',
    type: 'date',
    access: tylkoSerwer,
    admin: { hidden: true },
  },
  {
    name: 'emailOplaceniaO',
    label: 'E-mail o opłaceniu wysłany',
    type: 'date',
    access: tylkoSerwer,
    admin: { hidden: true },
  },
]
