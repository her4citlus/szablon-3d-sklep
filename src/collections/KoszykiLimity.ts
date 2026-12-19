/**
 * Limity koszyka (A-02). Koszyk gościa można tworzyć i zmieniać bez logowania, a wtyczka przy każdym
 * zapisie liczy sumę, czytając z bazy każdy wariant z osobna — bez limitów jedno żądanie z tysiącami
 * pozycji obciążało serwer i bazę.
 *
 * - `limitZmianKoszyka` (beforeOperation): limit na adres IP — nowe koszyki (`koszykNowy`) i zmiany
 *   (`koszykZmiana`, także przez endpointy wtyczki `/api/carts/:id/add-item` itd.). Wywołania
 *   z lokalnego API (kod serwera) nie są liczone. Przy tworzeniu koszyka okazjonalnie uruchamia
 *   porządki (`src/lib/porzadki.ts`: porzucone koszyki gości, nieopłacone przelewy).
 * - `rozmiarKoszyka` (beforeValidate — przed hookiem wtyczki, który czyta warianty): najwyżej
 *   `MAKS_LICZBA_POZYCJI` pozycji i ilość 1…`MAKS_ILOSC_POZYCJI` na pozycję; inaczej 400.
 * - rozmiar ciała żądania ogranicza `src/proxy.ts` (zanim Payload zacznie czytać JSON).
 */
import {
  APIError,
  ValidationError,
  type CollectionBeforeOperationHook,
  type CollectionBeforeValidateHook,
  type Endpoint,
  type PayloadHandler,
} from 'payload'

import { KOMUNIKAT_LIMITU, adresKlienta, sprawdzLimit } from '@/lib/bezpieczenstwo/limitProb'
import { uruchomPorzadkiOkazjonalnie } from '@/lib/porzadki'
import { MAKS_ILOSC_POZYCJI, MAKS_LICZBA_POZYCJI } from '@/lib/zamowienie/pozycje'

/** Flaga w `req.context`: żądanie zostało już policzone przez opakowany endpoint wtyczki. */
const POLICZONO = 'limitKoszykaPoliczony'

export const limitZmianKoszyka: CollectionBeforeOperationHook = ({ args, operation, req }) => {
  if (req.payloadAPI === 'local') return args
  if (operation !== 'create' && operation !== 'update' && operation !== 'delete') return args
  if (req.context?.[POLICZONO] === true) return args
  const ip = adresKlienta(req.headers)
  const wynik = sprawdzLimit(operation === 'create' ? 'koszykNowy' : 'koszykZmiana', ip)
  if (!wynik.dozwolone) throw new APIError(KOMUNIKAT_LIMITU, 429, { ponowZaS: wynik.ponowZaS }, true)
  if (operation === 'create') uruchomPorzadkiOkazjonalnie(req.payload)
  return args
}

/**
 * Endpointy wtyczki (`/api/carts/:id/add-item`, `update-item`, `remove-item`, `clear`, `merge`) wołają
 * `payload.update` z kopią żądania (`{...req}`), w której nie ma nagłówków — hook nie znałby adresu IP.
 * Dlatego limit dla nich liczymy tutaj, na oryginalnym żądaniu, i oznaczamy je w `context`.
 */
export function zLimitemKoszyka(endpoints: Endpoint[] | false | undefined): Endpoint[] | false | undefined {
  if (!endpoints) return endpoints
  return endpoints.map((endpoint) => {
    if (endpoint.method === 'get') return endpoint
    const pierwotny = endpoint.handler
    const handler: PayloadHandler = async (req) => {
      const wynik = sprawdzLimit('koszykZmiana', adresKlienta(req.headers))
      if (!wynik.dozwolone) {
        return Response.json(
          { errors: [{ message: KOMUNIKAT_LIMITU }] },
          { status: 429, headers: { 'Retry-After': String(wynik.ponowZaS) } },
        )
      }
      req.context = { ...req.context, [POLICZONO]: true }
      return pierwotny(req)
    }
    return { ...endpoint, handler }
  })
}

const bladPozycji = (message: string): ValidationError =>
  new ValidationError({ collection: 'carts', errors: [{ path: 'items', message }] })

export const rozmiarKoszyka: CollectionBeforeValidateHook = ({ data }) => {
  const pozycje = (data as { items?: unknown } | undefined)?.items
  if (pozycje === undefined || pozycje === null) return data
  if (!Array.isArray(pozycje)) throw bladPozycji('Nieprawidłowa zawartość koszyka.')
  if (pozycje.length > MAKS_LICZBA_POZYCJI) {
    throw bladPozycji(`W koszyku może być najwyżej ${MAKS_LICZBA_POZYCJI} pozycji.`)
  }
  for (const pozycja of pozycje) {
    const ilosc = (pozycja as { quantity?: unknown } | null)?.quantity
    if (ilosc === undefined) continue
    if (typeof ilosc !== 'number' || !Number.isInteger(ilosc) || ilosc < 1 || ilosc > MAKS_ILOSC_POZYCJI) {
      throw bladPozycji(`Ilość jednej pozycji musi być od 1 do ${MAKS_ILOSC_POZYCJI}.`)
    }
  }
  return data
}
