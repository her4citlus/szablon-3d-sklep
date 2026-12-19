// @vitest-environment node
/**
 * Zalogowany klient: po złożeniu zamówienia serwer zapisuje adres dostawy w jego książce adresów,
 * jeśli takiego jeszcze nie ma (src/lib/zamowienie/adresKlienta.ts). Gość niczego nie zapisuje.
 * Formularz podstawia imię i nazwisko z konta, gdy klient nie ma jeszcze adresu (`poczatkoweKlienta`).
 */
import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { poczatkoweKlienta } from '@/lib/zamowienie/adresKlienta'
import type { Address, User } from '@/payload-types'
import {
  daneZamowienia,
  koszykGoscia,
  koszykKlienta,
  nowyKlient,
  payloadTestowy,
  zloz,
} from '../../helpers/zamowienia'

let payload: Payload

beforeAll(async () => {
  payload = await payloadTestowy()
})

async function adresy(klient: User): Promise<Address[]> {
  const wynik = await payload.find({
    collection: 'addresses',
    where: { customer: { equals: klient.id } },
    overrideAccess: true,
    depth: 0,
    limit: 0,
    pagination: false,
  })
  return wynik.docs
}

async function zamowJako(klient: User, adres?: Record<string, string>) {
  const koszyk = await koszykKlienta(payload, klient)
  const dane = daneZamowienia({ id: koszyk.id })
  const wynik = await zloz(
    payload,
    adres ? { ...dane, adres: { ...dane.adres, ...adres } } : dane,
    {
      uzytkownik: klient,
    },
  )
  expect(wynik.status).toBe(201)
}

describe('zapis adresu po zamówieniu', () => {
  it('nowy adres trafia do książki adresów klienta', async () => {
    const klient = await nowyKlient(payload, 'adres-nowy')
    await zamowJako(klient)
    const zapisane = await adresy(klient)
    expect(zapisane).toHaveLength(1)
    expect(zapisane[0]).toMatchObject({
      firstName: 'Anna',
      lastName: 'Testowa',
      addressLine1: 'Długa 1/2',
      postalCode: '30-001',
      city: 'Kraków',
      phone: '+48 600 100 200',
      country: 'PL',
    })
  })

  it('ten sam adres drugi raz (inne spacje i wielkość liter) nie tworzy duplikatu', async () => {
    const klient = await nowyKlient(payload, 'adres-powtorka')
    await zamowJako(klient)
    await zamowJako(klient, { ulica: ' długa  1/2 ', miasto: 'KRAKÓW' })
    expect(await adresy(klient)).toHaveLength(1)
  })

  it('inny adres dopisuje drugi wpis', async () => {
    const klient = await nowyKlient(payload, 'adres-drugi')
    await zamowJako(klient)
    await zamowJako(klient, { ulica: 'Krótka 5', kodPocztowy: '31-002' })
    expect(await adresy(klient)).toHaveLength(2)
  })

  it('gość niczego nie zapisuje', async () => {
    const przed = await payload.count({ collection: 'addresses', overrideAccess: true })
    const { koszyk, sekret } = await koszykGoscia(payload)
    const wynik = await zloz(payload, daneZamowienia({ id: koszyk.id, sekret }))
    expect(wynik.status).toBe(201)
    const po = await payload.count({ collection: 'addresses', overrideAccess: true })
    expect(po.totalDocs).toBe(przed.totalDocs)
  })
})

describe('poczatkoweKlienta (podstawienie w formularzu)', () => {
  const klient = { email: 'anna@test.local', name: 'Anna Maria Testowa' } as User

  it('bez adresu: imię i nazwisko z konta', () => {
    expect(poczatkoweKlienta(klient, undefined)).toMatchObject({
      email: 'anna@test.local',
      imie: 'Anna',
      nazwisko: 'Maria Testowa',
      ulica: '',
    })
  })

  it('z adresem: dane z adresu mają pierwszeństwo', () => {
    const adres = {
      firstName: 'Perun',
      lastName: 'Kowalski',
      addressLine1: 'Długa 1',
      postalCode: '30-001',
      city: 'Kraków',
      phone: '600100200',
    } as Address
    expect(poczatkoweKlienta(klient, adres)).toMatchObject({
      imie: 'Perun',
      nazwisko: 'Kowalski',
      ulica: 'Długa 1',
      telefon: '600100200',
    })
  })

  it('konto bez nazwy: puste pola, nie „undefined”', () => {
    expect(poczatkoweKlienta({ email: 'x@test.local' } as User, undefined)).toMatchObject({
      imie: '',
      nazwisko: '',
    })
  })
})
