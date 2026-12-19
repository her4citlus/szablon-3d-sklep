/**
 * Dane rachunku do druku dla jednego zamówienia (widok `/admin/rachunek/:id`, tylko administrator).
 *
 * Elementy rachunku według biznes.gov.pl (https://www.biznes.gov.pl/pl/portal/00115): numer
 * porządkowy, data wystawienia, dane sprzedawcy i nabywcy, nazwa towaru lub usługi, kwota do
 * zapłaty. Przy sprzedaży bez firmy wystarczy imię i nazwisko — PESEL ani adres zamieszkania nie są
 * wymagane. Numer rachunku to numer zamówienia (jest unikalny i nadawany po kolei).
 */
import type { Payload } from 'payload'

import { checkRole } from '@/access/utilities'
import { czyStatusZamowienia, type StatusZamowienia } from '@/lib/zamowienie/statusy'
import { ETYKIETY_DOSTAWCY } from '@/panel/etykiety'
import type { Order, UstawieniaSklepu, User } from '@/payload-types'

const WZOR_ID = /^[A-Za-z0-9-]{1,64}$/
const WZOR_ID_LICZBOWEGO = /^\d{1,15}$/
const STANY_OPLACONE: readonly StatusZamowienia[] = ['oplacone', 'w-druku', 'wyslane']

export interface PozycjaRachunku {
  klucz: string
  nazwa: string
  /** „kolor: czarny, rozmiar: 24 cm”. */
  opis: string | null
  ilosc: number
  cenaGrosze: number
  wartoscGrosze: number
}

export interface DaneRachunku {
  zamowienieId: number | string
  numer: string
  dataWystawienia: string
  dataSprzedazy: string | null
  sprzedawca: { nazwa: string | null; nip: string | null; adres: string[] }
  nabywca: { nazwa: string | null; adres: string[]; email: string | null }
  pozycje: PozycjaRachunku[]
  dostawa: { nazwa: string; kwotaGrosze: number } | null
  sumaGrosze: number
  sposobPlatnosci: string
  zaplacono: boolean
  /** Sprzedawca zaznaczył w ustawieniach sprzedaż bez firmy. */
  bezFirmy: boolean
  /** Uwagi tylko na ekran: czego brakuje, żeby rachunek był pełny. */
  uwagi: string[]
}

const tekst = (w: string | null | undefined): string | null => w?.trim() || null
const niepuste = (lista: (string | null | undefined)[]): string[] =>
  lista.map(tekst).filter((w): w is string => w !== null)

function pozycje(zamowienie: Order): PozycjaRachunku[] {
  return (zamowienie.items ?? []).map((p, i) => {
    const cena = p.cenaJednostkowa ?? 0
    return {
      klucz: p.id ?? String(i),
      nazwa: p.nazwa ?? 'Produkt',
      opis:
        niepuste([
          p.kolor ? `kolor: ${p.kolor}` : null,
          p.rozmiar ? `rozmiar: ${p.rozmiar}` : null,
        ]).join(', ') || null,
      ilosc: p.quantity,
      cenaGrosze: cena,
      wartoscGrosze: p.wartosc ?? cena * p.quantity,
    }
  })
}

/** Rachunek z zamówienia i ustawień sklepu. Czysta funkcja. */
export function zbudujRachunek(
  zamowienie: Order,
  ustawienia: Pick<UstawieniaSklepu, 'bezFirmy' | 'sprzedawca'>,
  teraz: Date,
): DaneRachunku {
  const s = ustawienia.sprzedawca
  const a = zamowienie.shippingAddress
  const zaplacono =
    czyStatusZamowienia(zamowienie.status) && STANY_OPLACONE.includes(zamowienie.status)
  const dostawca = zamowienie.platnosc?.dostawca
  const sprzedawca = {
    nazwa: tekst(s?.nazwa),
    nip: tekst(s?.nip),
    adres: niepuste([s?.ulica, niepuste([s?.kodPocztowy, s?.miasto]).join(' ')]),
  }
  const nabywca = {
    nazwa: tekst([a?.firstName, a?.lastName].filter(Boolean).join(' ')),
    adres: niepuste([
      a?.company,
      niepuste([a?.addressLine1, a?.addressLine2]).join(', '),
      niepuste([a?.postalCode, a?.city]).join(' '),
    ]),
    email: tekst(zamowienie.customerEmail),
  }
  const uwagi = niepuste([
    sprzedawca.nazwa
      ? null
      : 'Brak imienia i nazwiska sprzedawcy — uzupełnij Ustawienia sklepu → Sprzedawca.',
    sprzedawca.adres.length > 0
      ? null
      : 'Brak adresu sprzedawcy — uzupełnij Ustawienia sklepu → Sprzedawca.',
    nabywca.nazwa ? null : 'W zamówieniu nie ma imienia i nazwiska kupującego.',
    zaplacono ? null : 'To zamówienie nie jest opłacone. Rachunek wystawia się zwykle po zapłacie.',
  ])
  return {
    zamowienieId: zamowienie.id,
    numer: zamowienie.numer ?? String(zamowienie.id),
    dataWystawienia: teraz.toISOString(),
    dataSprzedazy: zamowienie.platnosc?.potwierdzonoO ?? null,
    sprzedawca,
    nabywca,
    pozycje: pozycje(zamowienie),
    dostawa: zamowienie.dostawa?.nazwa
      ? { nazwa: zamowienie.dostawa.nazwa, kwotaGrosze: zamowienie.kwotaDostawy ?? 0 }
      : null,
    sumaGrosze: zamowienie.amount ?? 0,
    sposobPlatnosci: dostawca ? ETYKIETY_DOSTAWCY[dostawca] : 'Nie wybrano',
    zaplacono,
    bezFirmy: Boolean(ustawienia.bezFirmy?.wlaczone),
    uwagi,
  }
}

/**
 * Rachunek dla administratora albo `null`: brak logowania, konto bez roli administratora,
 * nieprawidłowy identyfikator albo nie ma takiego zamówienia. Dane czytane z pominięciem
 * kontroli dostępu, dlatego rola jest sprawdzana tutaj, przed odczytem.
 */
export async function pobierzRachunek(
  payload: Payload,
  user: User | null | undefined,
  id: unknown,
  teraz = new Date(),
): Promise<DaneRachunku | null> {
  if (!user || !checkRole(['admin'], user)) return null
  const wzor = payload.db.defaultIDType === 'number' ? WZOR_ID_LICZBOWEGO : WZOR_ID
  if (typeof id !== 'string' || !wzor.test(id)) return null
  const [zamowienie, ustawienia] = await Promise.all([
    payload.findByID({
      collection: 'orders',
      id,
      depth: 0,
      overrideAccess: true,
      disableErrors: true,
    }),
    payload.findGlobal({ slug: 'ustawienia-sklepu', depth: 0, overrideAccess: true }),
  ])
  return zamowienie ? zbudujRachunek(zamowienie, ustawienia, teraz) : null
}
