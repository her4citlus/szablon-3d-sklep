/**
 * Wspólne przygotowanie danych dla testów zamówień i bezpieczeństwa (baza testowa po `pnpm seed`).
 */
import { randomUUID } from 'crypto'
import { getPayload, type Payload } from 'payload'

import config from '@/payload.config'
import type { DaneZamowienia } from '@/lib/zamowienie/schemat'
import { zlozZamowienieNaSerwerze, type OdpowiedzZamowienia } from '@/lib/zamowienie/skladanie'
import type { Cart, Order, User } from '@/payload-types'

let instancja: Payload | null = null

/**
 * Wyraźnie fikcyjne dane do przelewu (rachunek z samych zer z poprawną sumą kontrolną). Bez nich
 * sklep nie oferuje przelewu, a zasiew celowo ich nie wpisuje — ustawia je dopiero przygotowanie testów.
 */
export const DANE_PRZELEWU_TESTOWE = {
  odbiorca: 'Sklep testowy (dane fikcyjne)',
  numerRachunku: 'PL04000000000000000000000000',
  telefonBlik: '',
  dopisek: '',
} as const

/** Uzupełnia dane do przelewu w bazie testowej, jeśli ich nie ma (kopia bazy po `pnpm seed`). */
async function ustawFikcyjneDanePrzelewu(payload: Payload): Promise<void> {
  const ustawienia = await payload.findGlobal({ slug: 'ustawienia-sklepu', overrideAccess: true })
  const p = ustawienia.platnosci
  if (p?.telefonBlik?.trim() || (p?.odbiorca?.trim() && p?.numerRachunku?.trim())) return
  await payload.updateGlobal({
    slug: 'ustawienia-sklepu',
    data: { platnosci: { ...DANE_PRZELEWU_TESTOWE } },
    overrideAccess: true,
  })
}

export async function payloadTestowy(): Promise<Payload> {
  if (!instancja) {
    const nowa = await getPayload({ config: await config })
    await ustawFikcyjneDanePrzelewu(nowa)
    instancja = nowa
  }
  return instancja
}

export const nowyKlucz = (): string => randomUUID()

/** Wariant „Wazon Spirala — <kolor> — 24 cm” (cena 11 900 gr). */
export async function wariantWazonu24(
  payload: Payload,
): Promise<{ produkt: number; wariant: number }> {
  const produkty = await payload.find({
    collection: 'products',
    where: { slug: { equals: 'wazon-spirala' } },
    limit: 1,
    depth: 0,
  })
  const produkt = produkty.docs[0]
  if (!produkt) throw new Error('Brak produktu wazon-spirala w bazie testowej (pnpm seed).')
  const warianty = await payload.find({
    collection: 'variants',
    where: { product: { equals: produkt.id } },
    limit: 0,
    depth: 0,
  })
  const wariant = warianty.docs.find((w) => w.priceInPLN === 11900 && /24 cm/.test(w.title ?? ''))
  if (!wariant) throw new Error('Brak wariantu 24 cm wazonu w bazie testowej.')
  return { produkt: produkt.id, wariant: wariant.id }
}

/** Koszyk gościa utworzony tak jak przez REST (bez uprawnień administratora); zwraca sekret. */
export async function koszykGoscia(
  payload: Payload,
  ilosc = 1,
): Promise<{ koszyk: Cart; sekret: string }> {
  const { produkt, wariant } = await wariantWazonu24(payload)
  const koszyk = await payload.create({
    collection: 'carts',
    data: { items: [{ product: produkt, variant: wariant, quantity: ilosc }], currency: 'PLN' },
    overrideAccess: false,
    depth: 0,
  })
  const sekret = (koszyk as Cart & { secret?: string }).secret
  if (!sekret) throw new Error('Koszyk gościa nie dostał sekretu.')
  return { koszyk, sekret }
}

export async function koszykKlienta(payload: Payload, klient: User, ilosc = 1): Promise<Cart> {
  const { produkt, wariant } = await wariantWazonu24(payload)
  return payload.create({
    collection: 'carts',
    data: {
      items: [{ product: produkt, variant: wariant, quantity: ilosc }],
      currency: 'PLN',
      customer: klient.id,
    },
    overrideAccess: false,
    user: klient,
    depth: 0,
  })
}

export async function nowyKlient(payload: Payload, imie = 'klient'): Promise<User> {
  return payload.create({
    collection: 'users',
    data: {
      email: `${imie}-${randomUUID().slice(0, 8)}@test.local`,
      password: `Haslo-${randomUUID()}`,
      name: imie,
      roles: ['customer'],
    },
    overrideAccess: true,
  })
}

export async function administrator(payload: Payload): Promise<User> {
  const wynik = await payload.find({
    collection: 'users',
    where: { roles: { contains: 'admin' } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (wynik.docs[0]) return wynik.docs[0]
  return payload.create({
    collection: 'users',
    data: {
      email: `admin-${randomUUID().slice(0, 8)}@test.local`,
      password: `Haslo-${randomUUID()}`,
      roles: ['admin'],
    },
    overrideAccess: true,
  })
}

export function daneZamowienia(
  koszyk: { id: number; sekret?: string },
  zmiany: Partial<DaneZamowienia> = {},
): DaneZamowienia {
  return {
    koszyk,
    email: 'kupujacy@test.local',
    adres: {
      imie: 'Anna',
      nazwisko: 'Testowa',
      ulica: 'Długa 1/2',
      kodPocztowy: '30-001',
      miasto: 'Kraków',
      telefon: '+48 600 100 200',
    },
    dostawa: { klucz: 'paczkomat', kodPunktu: 'KRA01M' },
    platnosc: { dostawca: 'przelew' },
    zgody: { regulamin: true },
    ...zmiany,
  }
}

export async function zloz(
  payload: Payload,
  dane: unknown,
  opcje: { klucz?: string; uzytkownik?: User | null } = {},
): Promise<OdpowiedzZamowienia> {
  return zlozZamowienieNaSerwerze(payload, {
    dane,
    kluczIdempotencji: opcje.klucz ?? nowyKlucz(),
    uzytkownik: opcje.uzytkownik ?? null,
  })
}

/** Składa zamówienie gościa i zwraca dokument zamówienia (rzuca, gdy się nie udało). */
export async function zamowienieGoscia(
  payload: Payload,
  zmiany: Partial<DaneZamowienia> = {},
): Promise<Order> {
  const { koszyk, sekret } = await koszykGoscia(payload)
  const wynik = await zloz(payload, daneZamowienia({ id: koszyk.id, sekret }, zmiany))
  if (wynik.tresc.rodzaj !== 'instrukcja' && wynik.tresc.rodzaj !== 'przekierowanie') {
    throw new Error(`Zamówienie nie powstało: ${JSON.stringify(wynik.tresc)}`)
  }
  return payload.findByID({
    collection: 'orders',
    id: wynik.tresc.zamowienie.id,
    depth: 0,
    overrideAccess: true,
  })
}
