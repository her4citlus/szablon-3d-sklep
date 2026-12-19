/**
 * Odczyt zamówienia dla strony potwierdzenia i lista dostawców — rdzeń funkcji z `./index.ts`,
 * przyjmujący `payload` i użytkownika jawnie (żeby dało się go testować bez serwera Next).
 */
import type { Payload } from 'payload'

import { checkRole } from '@/access/utilities'
import { adresSledzenia } from '@/lib/sklep/sledzenie'
import { kodRabatowyWidok } from '@/lib/kody/widok'
import { rowneBezpiecznie } from '@/platnosci/podpis'
import { instrukcjaPrzelewu } from '@/platnosci/przelew'
import { dostawcyDoZamowienia, dostepniDostawcy, zarejestrowaniDostawcy } from '@/platnosci/rejestr'
import type { DostawcaPlatnosci } from '@/platnosci/typy'
import type { Order, User } from '@/payload-types'
import { ETYKIETY_STATUSU, czyStatusZamowienia, type IdDostawcy } from './statusy'
import type { DostawcaPlatnosciWidok, IdDokumentu, ZamowienieWidok } from './typy'

const widokDostawcy = (d: DostawcaPlatnosci): DostawcaPlatnosciWidok => ({
  id: d.id,
  nazwa: d.nazwa,
  opis: d.opis,
})

/** Dostawcy skonfigurowani w `.env` (bez sprawdzania ustawień sklepu). */
export function listaDostawcow(): DostawcaPlatnosciWidok[] {
  return dostepniDostawcy().map(widokDostawcy)
}

/** Dostawcy do formularza zamówienia: skonfigurowani i gotowi (przelew tylko z danymi do wpłaty). */
export async function listaDostawcowDoZamowienia(
  payload: Payload,
): Promise<DostawcaPlatnosciWidok[]> {
  return (await dostawcyDoZamowienia(payload)).map(widokDostawcy)
}

const idZ = (w: unknown): number | string | null => {
  if (typeof w === 'number' || typeof w === 'string') return w
  if (w && typeof w === 'object' && 'id' in w) return (w as { id: number | string }).id
  return null
}

/** Te same reguły dla strony potwierdzenia i „Zapłać teraz”: administrator, właściciel albo token. */
export function czyMaDostep(
  zamowienie: Order,
  token: string | null | undefined,
  uzytkownik: User | null,
): boolean {
  if (uzytkownik && checkRole(['admin'], uzytkownik)) return true
  const wlasciciel = idZ(zamowienie.customer)
  if (uzytkownik && wlasciciel != null && String(wlasciciel) === String(uzytkownik.id)) return true
  return Boolean(token && zamowienie.accessToken && rowneBezpiecznie(token, zamowienie.accessToken))
}

/**
 * Zamówienie, jeśli wołający ma do niego prawo: administrator, właściciel (zalogowany klient)
 * albo ktokolwiek z poprawnym tokenem z adresu. W każdym innym przypadku `null` (strona: 404),
 * bez rozróżniania „nie istnieje” od „brak dostępu”.
 */
export async function zapytajZamowienie(
  payload: Payload,
  id: IdDokumentu,
  opcje: { token?: string | null; uzytkownik?: User | null } = {},
): Promise<ZamowienieWidok | null> {
  if (typeof id === 'string' && !/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null
  const zamowienie = await payload.findByID({
    collection: 'orders',
    id,
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
  })
  if (!zamowienie || !czyMaDostep(zamowienie, opcje.token, opcje.uzytkownik ?? null)) return null

  const status = czyStatusZamowienia(zamowienie.status) ? zamowienie.status : 'oczekuje-na-platnosc'
  const dostawca = (zamowienie.platnosc?.dostawca ?? null) as IdDostawcy | null
  const nazwaDostawcy = dostawca
    ? (zarejestrowaniDostawcy().find((d) => d.id === dostawca)?.nazwa ?? dostawca)
    : null
  const kwotaRazem = zamowienie.amount ?? 0
  const waluta = zamowienie.currency ?? 'PLN'
  const adres = zamowienie.shippingAddress

  return {
    id: zamowienie.id,
    numer: zamowienie.numer ?? '',
    status,
    statusOpis: ETYKIETY_STATUSU[status],
    utworzono: zamowienie.createdAt,
    email: zamowienie.customerEmail ?? null,
    pozycje: (zamowienie.items ?? []).map((p) => ({
      nazwa: p.nazwa ?? 'Produkt',
      kolor: p.kolor ?? null,
      rozmiar: p.rozmiar ?? null,
      napis: p.napis ?? null,
      ilosc: p.quantity,
      cenaJednostkowaGrosze: p.cenaJednostkowa ?? 0,
      wartoscGrosze: p.wartosc ?? 0,
    })),
    kwotaPozycjiGrosze: zamowienie.kwotaPozycji ?? 0,
    kwotaDostawyGrosze: zamowienie.kwotaDostawy ?? 0,
    kwotaRazemGrosze: kwotaRazem,
    waluta,
    dostawa: {
      klucz: zamowienie.dostawa?.klucz ?? null,
      nazwa: zamowienie.dostawa?.nazwa ?? null,
      cenaGrosze: zamowienie.dostawa?.cenaGrosze ?? 0,
      kodPunktu: zamowienie.dostawa?.kodPunktu ?? null,
    },
    adres: {
      imie: adres?.firstName ?? null,
      nazwisko: adres?.lastName ?? null,
      firma: adres?.company ?? null,
      ulica: adres?.addressLine1 ?? null,
      kodPocztowy: adres?.postalCode ?? null,
      miasto: adres?.city ?? null,
      telefon: adres?.phone ?? null,
    },
    platnosc: {
      dostawca,
      nazwaDostawcy,
      oplacone: status === 'oplacone' || status === 'w-druku' || status === 'wyslane',
      potwierdzonoO: zamowienie.platnosc?.potwierdzonoO ?? null,
    },
    instrukcjaPrzelewu:
      dostawca === 'przelew' && status === 'oczekuje-na-platnosc'
        ? await instrukcjaPrzelewu(payload, {
            numer: zamowienie.numer ?? '',
            kwotaGrosze: kwotaRazem,
            waluta,
          })
        : null,
    uwagi: zamowienie.uwagi ?? null,
    kodRabatowy: kodRabatowyWidok(zamowienie),
    koszykId: idZ(zamowienie.koszyk),
    przesylka: widokPrzesylki(zamowienie),
  }
}

function widokPrzesylki(zamowienie: Order): ZamowienieWidok['przesylka'] {
  const przewoznik = zamowienie.przesylka?.przewoznik?.trim() || null
  const numer = zamowienie.przesylka?.numer?.trim() || null
  if (!przewoznik && !numer) return null
  return {
    przewoznik,
    numer,
    adresSledzenia: adresSledzenia({ przewoznik, numer, nazwaDostawy: zamowienie.dostawa?.nazwa }),
  }
}
