/**
 * Historia zmian stanu zamówienia: kto, kiedy, z czego na co. Pole `historia` jest tylko do odczytu
 * (REST i formularz panelu nie mogą go zapisać); wpisy dopisuje wyłącznie serwer:
 * - hook `kontrolaStatusu` — przy każdej zmianie statusu przez `payload.update` (panel, kod serwera);
 * - `dopiszHistorie` — po przejściach robionych jednym warunkowym `UPDATE` z pominięciem hooków
 *   (webhook dostawcy, przyciski w panelu), gdzie zwykły zapis nie widzi zmiany statusu.
 */
import type { Field, Payload } from 'payload'

import { adminOnlyFieldAccess } from '@/access/adminOnlyFieldAccess'
import { ETYKIETY_STATUSU, STATUSY_ZAMOWIENIA } from '@/lib/zamowienie/statusy'
import type { StatusZamowienia } from '@/lib/zamowienie/statusy'
import type { IdDokumentu } from '@/lib/zamowienie/typy'
import type { Order } from '@/payload-types'

/** Flaga `req.context`: zmiana pochodzi z kodu serwera (REST/GraphQL nie przekazują kontekstu). */
export const KONTEKST_ZMIANA_SYSTEMOWA = 'zamowienieZmianaSystemowa'
/** Wpis do dopisania przy zapisie, w którym sam status się nie zmienia (ustawia tylko kod serwera). */
export const KONTEKST_WPIS_HISTORII = 'zamowienieWpisHistorii'

export const ZRODLA_ZMIANY = ['panel', 'dostawca', 'system'] as const
export type ZrodloZmiany = (typeof ZRODLA_ZMIANY)[number]

export const ETYKIETY_ZRODLA: Record<ZrodloZmiany, string> = {
  panel: 'Panel sprzedawcy',
  dostawca: 'Dostawca płatności',
  system: 'Sklep (automatycznie)',
}

/**
 * „Kto · skąd” do historii w panelu. Źródło pomijamy, gdy `kto` już się od niego zaczyna —
 * np. „dostawca płatności (testowy)” bez dopisku „· Dostawca płatności”.
 */
export function ktoIZrodlo(kto: string | null | undefined, zrodlo: unknown): string {
  const etykieta =
    typeof zrodlo === 'string' && zrodlo in ETYKIETY_ZRODLA
      ? ETYKIETY_ZRODLA[zrodlo as ZrodloZmiany]
      : ''
  const autor = (kto ?? '').trim()
  const czyPowtorzenie =
    etykieta !== '' && autor.toLocaleLowerCase('pl').startsWith(etykieta.toLocaleLowerCase('pl'))
  return [autor, czyPowtorzenie ? '' : etykieta].filter(Boolean).join(' · ')
}

export interface WpisHistorii {
  kiedy: string
  z: StatusZamowienia | null
  na: StatusZamowienia
  /** Adres e-mail administratora albo opis automatu; tekst, żeby przetrwał usunięcie konta. */
  kto: string
  zrodlo: ZrodloZmiany
}

export type NowyWpisHistorii = Omit<WpisHistorii, 'kiedy'> & { kiedy?: string }

const opcjeStatusu = STATUSY_ZAMOWIENIA.map((s) => ({ label: ETYKIETY_STATUSU[s], value: s }))
const tylkoOdczyt = { readOnly: true } as const

export const poleHistorii: Field = {
  name: 'historia',
  label: 'Historia zmian stanu',
  labels: { singular: 'Zmiana stanu', plural: 'Zmiany stanu' },
  type: 'array',
  access: { create: () => false, read: adminOnlyFieldAccess, update: () => false },
  admin: {
    // Historię pokazuje podsumowanie nad formularzem (PanelZamowienia); tu byłaby drugi raz.
    hidden: true,
    readOnly: true,
    initCollapsed: true,
    description: 'Zapisywana automatycznie przy każdej zmianie stanu. Nie da się jej edytować.',
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'kiedy',
          label: 'Kiedy',
          type: 'date',
          required: true,
          admin: { ...tylkoOdczyt, date: { pickerAppearance: 'dayAndTime' } },
        },
        { name: 'z', label: 'Z', type: 'select', options: opcjeStatusu, admin: tylkoOdczyt },
        {
          name: 'na',
          label: 'Na',
          type: 'select',
          required: true,
          options: opcjeStatusu,
          admin: tylkoOdczyt,
        },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'kto', label: 'Kto', type: 'text', required: true, admin: tylkoOdczyt },
        {
          name: 'zrodlo',
          label: 'Skąd',
          type: 'select',
          required: true,
          options: ZRODLA_ZMIANY.map((z) => ({ label: ETYKIETY_ZRODLA[z], value: z })),
          admin: tylkoOdczyt,
        },
      ],
    },
  ],
}

export function nowyWpis(wpis: NowyWpisHistorii): WpisHistorii {
  return { ...wpis, kiedy: wpis.kiedy ?? new Date().toISOString() }
}

/** Dotychczasowa historia + nowy wpis (nowa tablica, bez zmiany wejścia). */
export function zDopisanym(
  dotychczas: Order['historia'],
  wpis: NowyWpisHistorii,
): NonNullable<Order['historia']> {
  return [...(dotychczas ?? []), nowyWpis(wpis)]
}

export function czyWpisHistorii(wartosc: unknown): wartosc is NowyWpisHistorii {
  if (!wartosc || typeof wartosc !== 'object') return false
  const w = wartosc as Record<string, unknown>
  return (
    typeof w.na === 'string' &&
    (STATUSY_ZAMOWIENIA as readonly string[]).includes(w.na) &&
    typeof w.kto === 'string' &&
    typeof w.zrodlo === 'string' &&
    (ZRODLA_ZMIANY as readonly string[]).includes(w.zrodlo)
  )
}

/**
 * Dopisuje wpis po przejściu wykonanym warunkowym `UPDATE` (poza hookami). Tym samym zapisem
 * uzupełnia inne pola zamówienia (`dane`). Błąd jest logowany i nie cofa przejścia —
 * status jest już zmieniony, a brakujący wpis nie może blokować np. e-maila do klienta.
 */
export async function dopiszHistorie(
  payload: Payload,
  zamowienieId: IdDokumentu,
  wpis: NowyWpisHistorii,
  dane: Partial<Order> = {},
): Promise<Order | null> {
  try {
    return await payload.update({
      collection: 'orders',
      id: zamowienieId,
      data: dane,
      overrideAccess: true,
      depth: 0,
      // Bez przekazywania `req`: Payload dopisałby ten kontekst do żądania wołającego.
      context: { [KONTEKST_ZMIANA_SYSTEMOWA]: true, [KONTEKST_WPIS_HISTORII]: wpis },
    })
  } catch (blad) {
    payload.logger.error({
      err: blad,
      msg: `Zamówienie ${String(zamowienieId)}: stan zmieniony na „${ETYKIETY_STATUSU[wpis.na]}”, ale nie zapisano wpisu historii ani szczegółów.`,
    })
    return null
  }
}
