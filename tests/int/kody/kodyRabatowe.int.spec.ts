// @vitest-environment node
/**
 * Kody na darmową dostawę: serwer sam sprawdza kod przy składaniu zamówienia i sam liczy kwoty,
 * licznik użyć rośnie atomowo (także przy wyścigu o ostatnie użycie), anulowanie nieopłaconego
 * zamówienia zwalnia użycie, sprawdzenie kodu w formularzu daje jedną odpowiedź dla każdego
 * nieważnego kodu i ma limit prób, a kolekcji kodów nie czyta nikt poza administratorem.
 */
import { randomBytes } from 'crypto'
import type { Payload } from 'payload'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { wyczyscLimity } from '@/lib/bezpieczenstwo/limitProb'
import { LIMIT_SPRAWDZEN_KODU, sprawdzKodNaSerwerze } from '@/lib/kody/endpoint'
import { zwolnijUzycieKodu } from '@/lib/kody/uzycie'
import { KOMUNIKATY_KODU } from '@/lib/kody/zasady'
import { zapytajZamowienie } from '@/lib/zamowienie/zapytania'
import { wierszZamowienia } from '@/panel/eksport/csv'
import { wykonajPrzejscie } from '@/panel/zamowienie/przejscie'
import type { Dostawy, KodRabatowy, Order } from '@/payload-types'
import { rest } from '../../helpers/rest'
import {
  administrator,
  daneZamowienia,
  koszykGoscia,
  nowyKlient,
  payloadTestowy,
  zloz,
} from '../../helpers/zamowienia'

let payload: Payload

const GODZINA_MS = 60 * 60 * 1000
const CENA_PACZKOMATU = 1699
const CENA_WAZONU = 11900

const losowyKod = (): string => `KOD${randomBytes(5).toString('hex').toUpperCase()}`

async function nowyKod(dane: Partial<KodRabatowy> = {}): Promise<KodRabatowy> {
  return payload.create({
    collection: 'kody-rabatowe',
    data: { kod: losowyKod(), aktywny: true, ...dane },
    overrideAccess: true,
  })
}

async function odczytajKod(id: KodRabatowy['id']): Promise<KodRabatowy> {
  return payload.findByID({ collection: 'kody-rabatowe', id, depth: 0, overrideAccess: true })
}

async function dostawa(klucz: string): Promise<Dostawy> {
  const wynik = await payload.find({
    collection: 'dostawy',
    where: { klucz: { equals: klucz } },
    limit: 1,
    depth: 0,
  })
  const metoda = wynik.docs[0]
  if (!metoda) throw new Error(`Brak dostawy ${klucz} w bazie testowej.`)
  return metoda
}

/** Zamówienie gościa z kodem; zwraca odpowiedź serwera i koszyk (do sprawdzenia zajęcia). */
async function zlozZKodem(
  kod: string,
  zmiany: Parameters<typeof daneZamowienia>[1] = {},
  ilosc = 1,
) {
  const { koszyk, sekret } = await koszykGoscia(payload, ilosc)
  const wynik = await zloz(
    payload,
    daneZamowienia({ id: koszyk.id, sekret }, { ...zmiany, kodRabatowy: kod }),
  )
  return { wynik, koszyk }
}

async function zamowienieZWyniku(wynik: Awaited<ReturnType<typeof zloz>>): Promise<Order> {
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

/** Odmowa z błędem pola kodu; koszyk zostaje wolny, licznik bez zmian. */
async function oczekujOdmowy(kod: string, komunikat: string, zmiany = {}, ilosc = 1) {
  const { wynik, koszyk } = await zlozZKodem(kod, zmiany, ilosc)
  expect(wynik.status).toBe(400)
  if (wynik.tresc.rodzaj !== 'bledy') throw new Error(JSON.stringify(wynik.tresc))
  expect(wynik.tresc.bledy.kodRabatowy).toBe(komunikat)
  const poOdmowie = await payload.findByID({ collection: 'carts', id: koszyk.id, depth: 0 })
  expect(poOdmowie.purchasedAt ?? null).toBeNull()
}

beforeAll(async () => {
  payload = await payloadTestowy()
})

beforeEach(() => {
  wyczyscLimity()
})

describe('Kody rabatowe — kolekcja w panelu', () => {
  it('kod zapisany wielkimi literami; ta sama nazwa inną wielkością liter jest zajęta', async () => {
    const kod = losowyKod()
    const zapisany = await nowyKod({ kod: ` ${kod.toLowerCase()} ` })
    expect(zapisany.kod).toBe(kod)
    expect(zapisany.uzycia).toBe(0)
    await expect(nowyKod({ kod: kod.toLowerCase() })).rejects.toThrow()
  })

  it('odrzuca kod spoza wzoru (za krótki, znaki inne niż litery i cyfry)', async () => {
    await expect(nowyKod({ kod: 'AB1' })).rejects.toThrow()
    await expect(nowyKod({ kod: 'DISCORD-2026' })).rejects.toThrow()
    await expect(nowyKod({ kod: 'A'.repeat(21) })).rejects.toThrow()
  })

  it('licznika użyć nie ustawi się przy tworzeniu ani przy zapisie', async () => {
    const admin = await administrator(payload)
    const kod = await payload.create({
      collection: 'kody-rabatowe',
      data: { kod: losowyKod(), aktywny: true, uzycia: 50 },
      overrideAccess: false,
      user: admin,
    })
    expect(kod.uzycia).toBe(0)
    const poZapisie = await payload.update({
      collection: 'kody-rabatowe',
      id: kod.id,
      data: { uzycia: 7, opis: 'Dla serwera na Discordzie' },
      overrideAccess: false,
      user: admin,
    })
    expect(poZapisie.uzycia).toBe(0)
    expect(poZapisie.opis).toBe('Dla serwera na Discordzie')
  })

  it('brak publicznego odczytu: gość i klient nie czytają ani nie tworzą kodów', async () => {
    const kod = await nowyKod()
    const lista = await rest('GET', '/kody-rabatowe')
    expect(lista.status).toBe(403)
    const jeden = await rest('GET', `/kody-rabatowe/${kod.id}`)
    expect([403, 404]).toContain(jeden.status)
    expect(JSON.stringify(jeden.json)).not.toContain(kod.kod)
    const nowy = await rest('POST', '/kody-rabatowe', { body: { kod: losowyKod() } })
    expect(nowy.status).toBe(403)

    const klient = await nowyKlient(payload, 'kody')
    await expect(
      payload.find({ collection: 'kody-rabatowe', overrideAccess: false, user: klient }),
    ).rejects.toThrow()
  })
})

describe('Kody rabatowe — składanie zamówienia', () => {
  it('ważny kod (wpisany małymi literami): dostawa 0 gr, kod i ulga w zamówieniu, licznik +1', async () => {
    const kod = await nowyKod({ limitUzyc: 5 })
    const { wynik } = await zlozZKodem(kod.kod.toLowerCase())
    expect(wynik.status).toBe(201)
    if (wynik.tresc.rodzaj !== 'instrukcja') throw new Error(JSON.stringify(wynik.tresc))
    expect(wynik.tresc.instrukcja.kwotaGrosze).toBe(CENA_WAZONU)

    const zamowienie = await zamowienieZWyniku(wynik)
    expect(zamowienie.amount).toBe(CENA_WAZONU)
    expect(zamowienie.kwotaPozycji).toBe(CENA_WAZONU)
    expect(zamowienie.kwotaDostawy).toBe(0)
    expect(zamowienie.dostawa?.cenaGrosze).toBe(0)
    expect(zamowienie.kodRabatowy).toMatchObject({ kod: kod.kod, ulgaGrosze: CENA_PACZKOMATU })

    const transakcje = await payload.find({
      collection: 'transactions',
      where: { order: { equals: zamowienie.id } },
      depth: 0,
    })
    expect(transakcje.docs[0]?.amount).toBe(CENA_WAZONU)
    expect((await odczytajKod(kod.id)).uzycia).toBe(1)

    // Strona zamówienia i CSV pokazują kod i ulgę.
    const widok = await zapytajZamowienie(payload, zamowienie.id, {
      token: zamowienie.accessToken,
    })
    expect(widok?.kodRabatowy).toEqual({ kod: kod.kod, ulgaGrosze: CENA_PACZKOMATU })
    expect(wierszZamowienia(zamowienie)).toContain(`"${kod.kod}"`)
    expect(wierszZamowienia(zamowienie)).toContain('"16,99"')
  })

  it('nieistniejący kod: ogólna odmowa, zamówienie nie powstaje', async () => {
    await oczekujOdmowy(losowyKod(), KOMUNIKATY_KODU.niewazny)
  })

  it('kod wygasły, przed terminem i wyłączony: ta sama odmowa co nieistniejący', async () => {
    const teraz = Date.now()
    const wygasly = await nowyKod({ waznyDo: new Date(teraz - GODZINA_MS).toISOString() })
    const przedTerminem = await nowyKod({ waznyOd: new Date(teraz + GODZINA_MS).toISOString() })
    const wylaczony = await nowyKod({ aktywny: false })
    for (const kod of [wygasly, przedTerminem, wylaczony]) {
      await oczekujOdmowy(kod.kod, KOMUNIKATY_KODU.niewazny)
      expect((await odczytajKod(kod.id)).uzycia).toBe(0)
    }
  })

  it('kod w terminie (od wczoraj do jutra) działa', async () => {
    const teraz = Date.now()
    const kod = await nowyKod({
      waznyOd: new Date(teraz - 24 * GODZINA_MS).toISOString(),
      waznyDo: new Date(teraz + 24 * GODZINA_MS).toISOString(),
    })
    const { wynik } = await zlozZKodem(kod.kod)
    expect(wynik.status).toBe(201)
  })

  it('wyczerpany kod: ta sama odmowa co nieistniejący, licznik nie rośnie ponad limit', async () => {
    const kod = await nowyKod({ limitUzyc: 1 })
    expect((await zlozZKodem(kod.kod)).wynik.status).toBe(201)
    await oczekujOdmowy(kod.kod, KOMUNIKATY_KODU.niewazny)
    expect((await odczytajKod(kod.id)).uzycia).toBe(1)
  })

  it('poniżej minimalnej wartości koszyka: odmowa; od progu kod działa', async () => {
    const kod = await nowyKod({ minimalnaWartoscGrosze: 20000 })
    await oczekujOdmowy(kod.kod, KOMUNIKATY_KODU.minimum)
    // Dwa wazony (23 800 gr) — kurier, bo przy tej kwocie dostawa jeszcze kosztuje.
    const { wynik } = await zlozZKodem(kod.kod, { dostawa: { klucz: 'kurier' } }, 2)
    const zamowienie = await zamowienieZWyniku(wynik)
    expect(zamowienie.amount).toBe(2 * CENA_WAZONU)
    expect(zamowienie.kodRabatowy?.ulgaGrosze).toBeGreaterThan(0)
  })

  it('kod tylko dla wybranych dostaw: inna dostawa daje odmowę, właściwa działa', async () => {
    const kurier = await dostawa('kurier')
    const kod = await nowyKod({ dostawy: [kurier.id] })
    await oczekujOdmowy(kod.kod, KOMUNIKATY_KODU.dostawa)
    const { wynik } = await zlozZKodem(kod.kod, { dostawa: { klucz: 'kurier' } })
    const zamowienie = await zamowienieZWyniku(wynik)
    expect(zamowienie.kwotaDostawy).toBe(0)
    expect(zamowienie.kodRabatowy?.ulgaGrosze).toBe(kurier.cenaGrosze)
  })

  it('dostawa już bezpłatna (odbiór osobisty): kod nie jest zapisany i nie zużywa użycia', async () => {
    const kod = await nowyKod({ limitUzyc: 1 })
    const { wynik } = await zlozZKodem(kod.kod, { dostawa: { klucz: 'odbior' } })
    const zamowienie = await zamowienieZWyniku(wynik)
    expect(zamowienie.amount).toBe(CENA_WAZONU)
    expect(zamowienie.kodRabatowy?.kod ?? null).toBeNull()
    expect((await odczytajKod(kod.id)).uzycia).toBe(0)
  })

  it('próba zaniżenia: kwoty, ulga i darmowa dostawa podane przez klienta są pomijane', async () => {
    const kod = await nowyKod()
    const { koszyk, sekret } = await koszykGoscia(payload)
    const bezKodu = await zloz(payload, {
      ...daneZamowienia({ id: koszyk.id, sekret }),
      kwotaDostawy: 0,
      amount: 1,
      ulgaGrosze: 99999,
      darmowaDostawa: true,
      dostawa: { klucz: 'paczkomat', kodPunktu: 'KRA01M', cenaGrosze: 0 },
    })
    const zwykle = await zamowienieZWyniku(bezKodu)
    expect(zwykle.amount).toBe(CENA_WAZONU + CENA_PACZKOMATU)
    expect(zwykle.kwotaDostawy).toBe(CENA_PACZKOMATU)
    expect(zwykle.kodRabatowy?.kod ?? null).toBeNull()

    const drugi = await koszykGoscia(payload)
    const zKodem = await zloz(payload, {
      ...daneZamowienia({ id: drugi.koszyk.id, sekret: drugi.sekret }, { kodRabatowy: kod.kod }),
      kwotaDostawy: -5000,
      amount: 1,
      ulgaGrosze: 99999,
    })
    const zamowienie = await zamowienieZWyniku(zKodem)
    expect(zamowienie.amount).toBe(CENA_WAZONU)
    expect(zamowienie.kodRabatowy?.ulgaGrosze).toBe(CENA_PACZKOMATU)

    // Kod w innym kształcie niż tekst (np. obiekt z własną ulgą) to błąd formularza.
    const trzeci = await koszykGoscia(payload)
    const obiekt = await zloz(payload, {
      ...daneZamowienia({ id: trzeci.koszyk.id, sekret: trzeci.sekret }),
      kodRabatowy: { kod: kod.kod, ulgaGrosze: 99999 },
    })
    expect(obiekt.status).toBe(400)
  })

  it('wyścig o ostatnie użycie: z pięciu równoległych zamówień przechodzi dokładnie jedno', async () => {
    const kod = await nowyKod({ limitUzyc: 1 })
    const koszyki = await Promise.all([1, 2, 3, 4, 5].map(() => koszykGoscia(payload)))
    const wyniki = await Promise.all(
      koszyki.map(({ koszyk, sekret }) =>
        zloz(payload, daneZamowienia({ id: koszyk.id, sekret }, { kodRabatowy: kod.kod })),
      ),
    )
    const udane = wyniki.filter((w) => w.status === 201)
    expect(udane).toHaveLength(1)
    for (const odmowa of wyniki.filter((w) => w.status !== 201)) {
      expect(odmowa.status).toBe(400)
      if (odmowa.tresc.rodzaj !== 'bledy') throw new Error(JSON.stringify(odmowa.tresc))
      expect(odmowa.tresc.bledy.kodRabatowy).toBe(KOMUNIKATY_KODU.niewazny)
    }
    expect((await odczytajKod(kod.id)).uzycia).toBe(1)
    const zKodem = await payload.find({
      collection: 'orders',
      where: { 'kodRabatowy.kod': { equals: kod.kod } },
      depth: 0,
      overrideAccess: true,
    })
    expect(zKodem.totalDocs).toBe(1)
    // Przegrane zamówienia są wycofane, a ich koszyki wolne.
    const wolne = await Promise.all(
      koszyki.map(({ koszyk }) => payload.findByID({ collection: 'carts', id: koszyk.id })),
    )
    expect(wolne.filter((k) => !k.purchasedAt)).toHaveLength(4)
  })

  it('anulowanie nieopłaconego zamówienia zwalnia użycie (raz); opłacone zostaje policzone', async () => {
    const admin = await administrator(payload)
    const kod = await nowyKod({ limitUzyc: 1 })
    const pierwsze = await zamowienieZWyniku((await zlozZKodem(kod.kod)).wynik)
    expect((await odczytajKod(kod.id)).uzycia).toBe(1)

    const anulowanie = await wykonajPrzejscie(payload, {
      zamowienieId: pierwsze.id,
      na: 'anulowane',
      administrator: admin,
    })
    expect(anulowanie).toMatchObject({ ok: true })
    expect((await odczytajKod(kod.id)).uzycia).toBe(0)
    // Drugie zwolnienie tego samego zamówienia nic nie zmienia.
    await zwolnijUzycieKodu(payload, pierwsze.id)
    expect((await odczytajKod(kod.id)).uzycia).toBe(0)

    // Zwolnione użycie wraca do puli: kolejny klient może użyć kodu.
    const drugie = await zamowienieZWyniku((await zlozZKodem(kod.kod)).wynik)
    expect((await odczytajKod(kod.id)).uzycia).toBe(1)
    await wykonajPrzejscie(payload, {
      zamowienieId: drugie.id,
      na: 'oplacone',
      administrator: admin,
    })
    await wykonajPrzejscie(payload, {
      zamowienieId: drugie.id,
      na: 'anulowane',
      administrator: admin,
    })
    expect((await odczytajKod(kod.id)).uzycia).toBe(1)
  })
})

describe('Kody rabatowe — sprawdzenie w formularzu', () => {
  const sprawdz = async (kod: string, dostawaKlucz = 'paczkomat') => {
    const { koszyk, sekret } = await koszykGoscia(payload)
    return sprawdzKodNaSerwerze(payload, {
      dane: { kod, koszyk: { id: koszyk.id, sekret }, dostawa: dostawaKlucz },
      uzytkownik: null,
    })
  }

  it('działający kod: tylko potwierdzenie i kod w zapisie sklepu; nic nie zużywa', async () => {
    const kod = await nowyKod({ limitUzyc: 1 })
    const wynik = await sprawdz(kod.kod.toLowerCase())
    expect(wynik.status).toBe(200)
    // `dostawy: null` — kod obejmuje każdą dostawę (formularz zeruje wtedy wszystkie opcje).
    expect(wynik.tresc).toEqual({ dziala: true, kod: kod.kod, dostawy: null })
    expect((await odczytajKod(kod.id)).uzycia).toBe(0)
  })

  it('nieistniejący, wygasły, przed terminem i wyczerpany kod: identyczna odpowiedź', async () => {
    const teraz = Date.now()
    const wyczerpany = await nowyKod({ limitUzyc: 1 })
    await zlozZKodem(wyczerpany.kod)
    const kody = [
      losowyKod(),
      (await nowyKod({ waznyDo: new Date(teraz - GODZINA_MS).toISOString() })).kod,
      (await nowyKod({ waznyOd: new Date(teraz + GODZINA_MS).toISOString() })).kod,
      wyczerpany.kod,
    ]
    const odpowiedzi = await Promise.all(kody.map((k) => sprawdz(k)))
    for (const odpowiedz of odpowiedzi) {
      expect(odpowiedz).toEqual({
        status: 200,
        tresc: { dziala: false, komunikat: KOMUNIKATY_KODU.niewazny },
      })
    }
  })

  it('poniżej minimum i zła dostawa: ogólny powód bez kwot i nazw', async () => {
    const kurier = await dostawa('kurier')
    const minimum = await nowyKod({ minimalnaWartoscGrosze: 50000 })
    expect((await sprawdz(minimum.kod)).tresc).toEqual({
      dziala: false,
      komunikat: KOMUNIKATY_KODU.minimum,
    })
    const tylkoKurier = await nowyKod({ dostawy: [kurier.id] })
    expect((await sprawdz(tylkoKurier.kod)).tresc).toEqual({
      dziala: false,
      komunikat: KOMUNIKATY_KODU.dostawa,
    })
    expect((await sprawdz(tylkoKurier.kod, 'kurier')).tresc).toMatchObject({ dziala: true })
  })

  it('kod tylko dla części dostaw: odpowiedź podaje klucze objętych dostaw', async () => {
    const kurier = await dostawa('kurier')
    const tylkoKurier = await nowyKod({ dostawy: [kurier.id] })
    expect((await sprawdz(tylkoKurier.kod, 'kurier')).tresc).toEqual({
      dziala: true,
      kod: tylkoKurier.kod,
      dostawy: ['kurier'],
    })
  })

  it('cudzy koszyk (zły sekret) nie jest sprawdzany', async () => {
    const kod = await nowyKod()
    const { koszyk } = await koszykGoscia(payload)
    const wynik = await sprawdzKodNaSerwerze(payload, {
      dane: { kod: kod.kod, koszyk: { id: koszyk.id, sekret: 'a'.repeat(40) } },
      uzytkownik: null,
    })
    expect(wynik.status).toBe(404)
    expect(wynik.tresc).toMatchObject({ dziala: false })
  })

  it('POST /api/kod-rabatowy: limit prób z jednego adresu, potem 429 z Retry-After', async () => {
    const ip = '203.0.113.91'
    const statusy: number[] = []
    let ostatnia: Awaited<ReturnType<typeof rest>> | null = null
    for (let i = 0; i <= LIMIT_SPRAWDZEN_KODU.limit; i++) {
      ostatnia = await rest('POST', '/kod-rabatowy', {
        body: { kod: losowyKod(), koszyk: { id: 1 } },
        naglowki: { 'x-forwarded-for': ip },
      })
      statusy.push(ostatnia.status)
    }
    expect(statusy.slice(0, -1).every((s) => s !== 429)).toBe(true)
    expect(ostatnia?.status).toBe(429)
    expect(Number(ostatnia?.naglowki.get('Retry-After'))).toBeGreaterThan(0)
    expect(ostatnia?.json).toMatchObject({ dziala: false })
    // Inny adres ma własny licznik.
    const inny = await rest('POST', '/kod-rabatowy', {
      body: { kod: losowyKod(), koszyk: { id: 1 } },
      naglowki: { 'x-forwarded-for': '203.0.113.92' },
    })
    expect(inny.status).not.toBe(429)
  })
})
