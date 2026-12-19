/**
 * Adres zalogowanego klienta przy zamówieniu:
 * - `poczatkoweKlienta` — co podstawić w formularzu (pierwszy zapisany adres, a bez niego imię
 *   i nazwisko z konta);
 * - `zapiszAdresKlienta` — po złożeniu zamówienia dopisuje adres dostawy do książki adresów, jeśli
 *   takiego jeszcze nie ma. Błąd zapisu tylko trafia do logu: zamówienie jest już złożone.
 */
import type { Payload } from 'payload'

import { checkRole } from '@/access/utilities'
import type { PolaZamowienia } from '@/lib/sklep/zamowienie'
import type { Address, User } from '@/payload-types'
import type { DaneZamowienia } from './schemat'

type AdresZamowienia = DaneZamowienia['adres']

/** Pola formularza dla zalogowanego klienta; gość dostaje pusty formularz (bez tej funkcji). */
export function poczatkoweKlienta(
  klient: Pick<User, 'email' | 'name'>,
  adres: Address | undefined,
): Partial<PolaZamowienia> {
  const [imieZKonta = '', ...reszta] = (klient.name ?? '').trim().split(/\s+/)
  return {
    email: klient.email,
    imie: adres?.firstName ?? imieZKonta,
    nazwisko: adres?.lastName ?? reszta.join(' '),
    telefon: adres?.phone ?? '',
    ulica: [adres?.addressLine1, adres?.addressLine2].filter(Boolean).join(' '),
    kodPocztowy: adres?.postalCode ?? '',
    miasto: adres?.city ?? '',
  }
}

/** Porównanie adresów bez różnic w spacjach i wielkości liter. */
const znormalizuj = (wartosc: string | null | undefined): string =>
  (wartosc ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pl-PL')

const odciskAdresu = (a: {
  imie: string | null | undefined
  nazwisko: string | null | undefined
  ulica: string | null | undefined
  kod: string | null | undefined
  miasto: string | null | undefined
  telefon: string | null | undefined
}): string => [a.imie, a.nazwisko, a.ulica, a.kod, a.miasto, a.telefon].map(znormalizuj).join('|')

export async function zapiszAdresKlienta(
  payload: Payload,
  klient: User | null,
  adres: AdresZamowienia,
): Promise<void> {
  // Tylko konto klienta: gość nie ma książki adresów, a administrator nie zapisuje adresów kupujących.
  if (!klient || !checkRole(['customer'], klient)) return
  try {
    const { docs } = await payload.find({
      collection: 'addresses',
      where: { customer: { equals: klient.id } },
      overrideAccess: true,
      depth: 0,
      limit: 0,
      pagination: false,
    })
    const nowy = odciskAdresu({
      imie: adres.imie,
      nazwisko: adres.nazwisko,
      ulica: adres.ulica,
      kod: adres.kodPocztowy,
      miasto: adres.miasto,
      telefon: adres.telefon,
    })
    const jest = docs.some(
      (d) =>
        odciskAdresu({
          imie: d.firstName,
          nazwisko: d.lastName,
          ulica: [d.addressLine1, d.addressLine2].filter(Boolean).join(' '),
          kod: d.postalCode,
          miasto: d.city,
          telefon: d.phone,
        }) === nowy,
    )
    if (jest) return
    await payload.create({
      collection: 'addresses',
      data: {
        customer: klient.id,
        firstName: adres.imie,
        lastName: adres.nazwisko,
        company: adres.firma || null,
        addressLine1: adres.ulica,
        postalCode: adres.kodPocztowy,
        city: adres.miasto,
        phone: adres.telefon,
        country: 'PL',
      },
      overrideAccess: true,
      depth: 0,
    })
  } catch (e) {
    payload.logger.error({ err: e, msg: `Nie zapisano adresu dostawy klienta ${klient.id}.` })
  }
}
