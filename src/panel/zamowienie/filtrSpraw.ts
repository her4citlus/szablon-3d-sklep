/**
 * Filtr listy zamówień „Płatność do sprawdzenia”: zamówienia z co najmniej jedną nierozstrzygniętą
 * sprawą płatności (kolekcja `sprawy-platnosci`, pole join `sprawyPlatnosci` zamówienia).
 *
 * Adres listy NIE niesie warunku `where[...][sprawyPlatnosci.rozstrzygnieta]`: panel Payload odtwarza
 * każdy warunek z adresu w oknie „Filtry” i szuka go wśród pól, które umie filtrować. Ścieżki przez
 * pole join tam nie ma, więc komponent filtrów rzucał wyjątek (`reading 'value'`). Zamiast tego adres
 * ma własny parametr `sprawy=do-sprawdzenia`, a warunek dokłada po stronie serwera filtr bazowy listy
 * (`admin.baseFilter` zamówień). Filtry ustawiane ręcznie w panelu łączą się z nim przez AND.
 *
 * Pulpit liczy zamówienia tym samym warunkiem (`WARUNEK_SPRAW_DO_SPRAWDZENIA`), więc pokazuje
 * dokładnie te zamówienia, które pokaże lista. Plik nie importuje kodu serwera — używa go też
 * komponent kliencki `FiltryZamowien`.
 */
import type { BaseFilter, Where } from 'payload'

export const WARUNEK_SPRAW_DO_SPRAWDZENIA: Where = {
  'sprawyPlatnosci.rozstrzygnieta': { equals: false },
}

/** Parametr adresu listy zamówień włączający filtr spraw. */
export const PARAMETR_SPRAW = 'sprawy'
/** Jedyna wartość parametru, którą filtr rozpoznaje; inna (albo brak) nie zawęża listy. */
export const SPRAWY_DO_SPRAWDZENIA = 'do-sprawdzenia'

export function adresZamowienZeSprawami(): string {
  const parametry = new URLSearchParams()
  parametry.set(PARAMETR_SPRAW, SPRAWY_DO_SPRAWDZENIA)
  parametry.set('sort', 'createdAt')
  return `/admin/collections/orders?${parametry.toString()}`
}

/**
 * Filtr bazowy listy zamówień w panelu: przy `?sprawy=do-sprawdzenia` zawęża listę do zamówień ze
 * sprawą do sprawdzenia, w każdym innym przypadku nic nie zmienia. Tylko zawęża (AND z resztą
 * zapytania) — nie daje dostępu do niczego, czego lista i tak by nie pokazała.
 */
export const filtrSprawListy: BaseFilter = ({ req }) =>
  req.query?.[PARAMETR_SPRAW] === SPRAWY_DO_SPRAWDZENIA ? WARUNEK_SPRAW_DO_SPRAWDZENIA : null
