/**
 * Zmiana stanu zamówienia przyciskiem w panelu.
 *
 * Te same reguły co wszędzie (`dozwolonePrzejscia`) i ta sama jednorazowość co webhook dostawcy:
 * stan zmienia jedno `UPDATE … WHERE status = <poprzedni> RETURNING` (`warunkowaZmianaStatusu`).
 * Z dwóch równoczesnych kliknięć (albo kliknięcia i webhooka) przechodzi dokładnie jedno i tylko
 * ono wykonuje skutki: wpis historii, e-mail do klienta, zamknięcie transakcji.
 */
import type { Payload } from 'payload'

import { dopiszHistorie } from '@/collections/Zamowienia/historia'
import { skutkiZmianyStanu } from '@/lib/zamowienie/poZmianieStanu'
import {
  ETYKIETY_STATUSU,
  czyStatusZamowienia,
  dozwolonePrzejscia,
  type StatusZamowienia,
} from '@/lib/zamowienie/statusy'
import type { IdDokumentu } from '@/lib/zamowienie/typy'
import type { Order, User } from '@/payload-types'
import { warunkowaZmianaStatusu } from '@/platnosci/przejscieStanu'
import { sprawdzPrzesylke, type DanePrzesylki } from './przesylka'

export { MAKS_DLUGOSC_PRZESYLKI, sprawdzPrzesylke, type DanePrzesylki } from './przesylka'

export type WynikPrzejsciaPanelu =
  | {
      ok: true
      status: 200
      zamowienie: { id: IdDokumentu; numer: string; status: StatusZamowienia }
    }
  | { ok: false; status: 400 | 404 | 409; komunikat: string }

const odmowa = (status: 400 | 404 | 409, komunikat: string): WynikPrzejsciaPanelu => ({
  ok: false,
  status,
  komunikat,
})

/**
 * Znaczniki, które pozwoliły przywrócić anulowane zamówienie, są zużyte: bez wyzerowania to samo
 * zamówienie dałoby się po ponownym anulowaniu przywrócić drugi raz, a pulpit pokazywałby je
 * w „Płatnościach do wyjaśnienia” bez końca. Ślad zostaje w historii zmian stanu.
 * Zerowane w tym samym warunkowym UPDATE co zmiana stanu (klucze kolumn drizzle), więc nie zostaną
 * przy błędzie późniejszego zapisu szczegółów.
 */
const ZUZYTE_ZNACZNIKI = {
  wplataDoWyjasnienia_kwotaGrosze: null,
  wplataDoWyjasnienia_waluta: null,
  wplataDoWyjasnienia_otrzymanoO: null,
  wplataDoWyjasnienia_dostawca: null,
  wplataDoWyjasnienia_idPlatnosci: null,
  anulowanoAutomatycznieO: null,
} as const

function uzupelnienie(
  zamowienie: Order,
  na: StatusZamowienia,
  administrator: User,
  przesylka: DanePrzesylki,
): Partial<Order> {
  const teraz = new Date().toISOString()
  if (na === 'oplacone') {
    return {
      platnosc: {
        ...(zamowienie.platnosc ?? {}),
        potwierdzonoO: teraz,
        potwierdzil: administrator.id,
        sposobPotwierdzenia: 'recznie',
      },
    }
  }
  if (na === 'wyslane') {
    return {
      przesylka: { przewoznik: przesylka.przewoznik, numer: przesylka.numer, wyslanoO: teraz },
    }
  }
  return {}
}

export async function wykonajPrzejscie(
  payload: Payload,
  argumenty: {
    zamowienieId: IdDokumentu
    na: unknown
    administrator: User
    przesylka?: { przewoznik?: unknown; numer?: unknown }
  },
): Promise<WynikPrzejsciaPanelu> {
  const { zamowienieId, na, administrator } = argumenty
  if (!czyStatusZamowienia(na)) return odmowa(400, 'Nieznany stan zamówienia.')

  const przesylka =
    na === 'wyslane'
      ? sprawdzPrzesylke(argumenty.przesylka ?? {})
      : { przewoznik: null, numer: null }
  if ('blad' in przesylka) return odmowa(400, przesylka.blad)

  const zamowienie = await payload.findByID({
    collection: 'orders',
    id: zamowienieId,
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
  })
  if (!zamowienie) return odmowa(404, 'Nie ma takiego zamówienia.')

  const obecny = zamowienie.status
  if (!czyStatusZamowienia(obecny) || !dozwolonePrzejscia(zamowienie).includes(na)) {
    const z = czyStatusZamowienia(obecny) ? ETYKIETY_STATUSU[obecny] : String(obecny)
    return odmowa(
      409,
      `Nie można zmienić stanu z „${z}” na „${ETYKIETY_STATUSU[na]}”. Odśwież stronę, żeby zobaczyć aktualny stan.`,
    )
  }

  const przywrocenie = obecny === 'anulowane' && na === 'oplacone'
  if (
    !(await warunkowaZmianaStatusu(
      payload,
      zamowienie.id,
      obecny,
      na,
      przywrocenie ? ZUZYTE_ZNACZNIKI : {},
    ))
  ) {
    return odmowa(
      409,
      'Stan tego zamówienia zmienił się przed chwilą (np. przyszła płatność). Odśwież stronę.',
    )
  }

  // Od tej chwili stan jest zmieniony; to wywołanie jako jedyne wykonuje skutki.
  const dane = uzupelnienie(zamowienie, na, administrator, przesylka)
  const zapisane = await dopiszHistorie(
    payload,
    zamowienie.id,
    { z: obecny, na, kto: administrator.email, zrodlo: 'panel' },
    dane,
  )
  // Gdyby zapis szczegółów się nie udał, e-mail i tak dostaje dane z formularza.
  const aktualne: Order = zapisane ?? { ...zamowienie, ...dane, status: na }
  await skutkiZmianyStanu(payload, aktualne, obecny, na)

  return {
    ok: true,
    status: 200,
    zamowienie: { id: zamowienie.id, numer: zamowienie.numer ?? '', status: na },
  }
}
