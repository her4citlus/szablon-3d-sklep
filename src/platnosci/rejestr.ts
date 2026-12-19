/**
 * Rejestr dostawców płatności. Sprawdzany przy każdym wywołaniu (nie raz przy starcie), więc
 * zmiana `.env` + restart włącza dostawcę, a testy mogą zmieniać środowisko.
 *
 * Dostawca `testowy` jest rejestrowany tylko w trybie development/test z flagą `PLATNOSCI_TESTOWE=1`.
 */
import type { Payload } from 'payload'

import { dostawcaPayU } from './payu'
import { dostawcaPrzelew } from './przelew'
import { dostawcaPrzelewy24 } from './przelewy24'
import { dostawcaStripe } from './stripe'
import { czyTestowyDozwolony, dostawcaTestowy } from './testowy'
import type { DostawcaPlatnosci } from './typy'

/** Wszyscy zarejestrowani w tym środowisku (także bez kluczy). Kolejność = kolejność na liście. */
export function zarejestrowaniDostawcy(): DostawcaPlatnosci[] {
  const lista: DostawcaPlatnosci[] = [
    dostawcaPrzelew,
    dostawcaStripe,
    dostawcaPrzelewy24,
    dostawcaPayU,
  ]
  if (czyTestowyDozwolony()) lista.push(dostawcaTestowy)
  return lista
}

/** Dostawcy gotowi do użycia (skonfigurowani). */
export function dostepniDostawcy(): DostawcaPlatnosci[] {
  return zarejestrowaniDostawcy().filter((d) => d.czySkonfigurowany())
}

/** Dostawca po id, tylko jeśli jest zarejestrowany i skonfigurowany; inaczej null. */
export function znajdzDostawce(id: string): DostawcaPlatnosci | null {
  return dostepniDostawcy().find((d) => d.id === id) ?? null
}

/**
 * Dostawcy, których klient może wybrać przy nowym zamówieniu: skonfigurowani i gotowi według
 * ustawień sklepu (np. przelew tylko z danymi do wpłaty). Webhooki i istniejące zamówienia używają
 * `znajdzDostawce` — brak danych w ustawieniach nie może zablokować potwierdzenia wpłaty.
 */
export async function dostawcyDoZamowienia(payload: Payload): Promise<DostawcaPlatnosci[]> {
  const dostepni = dostepniDostawcy()
  const gotowi = await Promise.all(
    dostepni.map((d) => (d.czyGotowy ? d.czyGotowy({ payload }) : Promise.resolve(true))),
  )
  return dostepni.filter((_, i) => gotowi[i])
}

export async function znajdzDostawceDoZamowienia(
  payload: Payload,
  id: string,
): Promise<DostawcaPlatnosci | null> {
  return (await dostawcyDoZamowienia(payload)).find((d) => d.id === id) ?? null
}
