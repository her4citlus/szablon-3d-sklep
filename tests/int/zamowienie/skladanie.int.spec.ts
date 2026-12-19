// @vitest-environment node
/**
 * Składanie zamówienia: kwoty liczone na serwerze, dostawa i próg, idempotencja, dostęp do koszyka.
 */
import type { Payload } from 'payload'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { dostawcaPrzelew } from '@/platnosci/przelew'

import type { User } from '@/payload-types'
import {
  daneZamowienia,
  koszykGoscia,
  koszykKlienta,
  nowyKlient,
  nowyKlucz,
  payloadTestowy,
  zloz,
} from '../../helpers/zamowienia'

let payload: Payload

beforeAll(async () => {
  payload = await payloadTestowy()
})

describe('POST /api/zamowienie — przelew i kwoty', () => {
  it('wazon 24 cm + paczkomat = 13 599 gr, status „oczekuje na płatność”, migawka pozycji, instrukcja przelewu', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload)
    const wynik = await zloz(payload, daneZamowienia({ id: koszyk.id, sekret }))

    expect(wynik.status).toBe(201)
    expect(wynik.tresc.rodzaj).toBe('instrukcja')
    if (wynik.tresc.rodzaj !== 'instrukcja') return
    const { zamowienie, instrukcja } = wynik.tresc
    expect(zamowienie.numer).toMatch(/^W-\d{4}-\d{4,}$/)
    expect(zamowienie.token).toMatch(/^[0-9a-f-]{36}$/)
    expect(zamowienie.adresPotwierdzenia).toBe(
      `/zamowienie/${zamowienie.id}?token=${zamowienie.token}`,
    )
    expect(instrukcja.tytul).toBe(zamowienie.numer)
    expect(instrukcja.kwotaGrosze).toBe(13599)

    const dok = await payload.findByID({ collection: 'orders', id: zamowienie.id, depth: 0 })
    expect(dok.status).toBe('oczekuje-na-platnosc')
    expect(dok.amount).toBe(13599)
    expect(dok.kwotaPozycji).toBe(11900)
    expect(dok.kwotaDostawy).toBe(1699)
    expect(dok.currency).toBe('PLN')
    expect(dok.dostawa).toMatchObject({ klucz: 'paczkomat', cenaGrosze: 1699, kodPunktu: 'KRA01M' })
    expect(dok.platnosc?.dostawca).toBe('przelew')
    expect(dok.customer ?? null).toBeNull()
    expect(dok.items?.[0]).toMatchObject({
      nazwa: 'Wazon Spirala',
      rozmiar: '24 cm',
      quantity: 1,
      cenaJednostkowa: 11900,
      wartosc: 11900,
    })
    expect(dok.items?.[0]?.kolor).toBeTruthy()

    const transakcje = await payload.find({
      collection: 'transactions',
      where: { order: { equals: zamowienie.id } },
      depth: 0,
    })
    expect(transakcje.docs).toHaveLength(1)
    expect(transakcje.docs[0]).toMatchObject({
      status: 'pending',
      amount: 13599,
      currency: 'PLN',
      dostawca: 'przelew',
    })

    const poZakupie = await payload.findByID({ collection: 'carts', id: koszyk.id, depth: 0 })
    expect(poZakupie.purchasedAt).toBeTruthy()
  })

  it('podmieniona cena, kwota i rabat w żądaniu oraz zmieniona suma koszyka nie zmieniają kwoty', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload)
    // Klient z sekretem może zmieniać swój koszyk przez REST — próbuje wpisać własną sumę.
    await payload.update({
      collection: 'carts',
      id: koszyk.id,
      data: { subtotal: 1 },
      overrideAccess: false,
      context: { cartSecret: sekret },
    })
    const zmanipulowane = {
      ...daneZamowienia({ id: koszyk.id, sekret }),
      kwota: 1,
      amount: 1,
      cena: 1,
      rabat: 99,
      kwotaDostawy: 0,
      items: [{ cenaJednostkowa: 1 }],
    }
    const wynik = await zloz(payload, zmanipulowane)
    expect(wynik.status).toBe(201)
    if (wynik.tresc.rodzaj !== 'instrukcja') throw new Error(JSON.stringify(wynik.tresc))
    const dok = await payload.findByID({
      collection: 'orders',
      id: wynik.tresc.zamowienie.id,
      depth: 0,
    })
    expect(dok.amount).toBe(13599)
    expect(dok.items?.[0]?.cenaJednostkowa).toBe(11900)
  })

  it('próg darmowej dostawy: 3 × 11 900 gr ≥ 250 zł → dostawa 0', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload, 3)
    const wynik = await zloz(payload, daneZamowienia({ id: koszyk.id, sekret }))
    if (wynik.tresc.rodzaj !== 'instrukcja') throw new Error(JSON.stringify(wynik.tresc))
    const dok = await payload.findByID({
      collection: 'orders',
      id: wynik.tresc.zamowienie.id,
      depth: 0,
    })
    expect(dok.kwotaPozycji).toBe(35700)
    expect(dok.kwotaDostawy).toBe(0)
    expect(dok.amount).toBe(35700)
  })

  it('poniżej progu dostawa jest płatna (kurier bez punktu)', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload, 2)
    const wynik = await zloz(
      payload,
      daneZamowienia({ id: koszyk.id, sekret }, { dostawa: { klucz: 'kurier' } }),
    )
    if (wynik.tresc.rodzaj !== 'instrukcja') throw new Error(JSON.stringify(wynik.tresc))
    const dok = await payload.findByID({
      collection: 'orders',
      id: wynik.tresc.zamowienie.id,
      depth: 0,
    })
    expect(dok.kwotaPozycji).toBe(23800)
    expect(dok.kwotaDostawy).toBeGreaterThan(0)
    expect(dok.amount).toBe(23800 + (dok.kwotaDostawy ?? 0))
    expect(dok.dostawa?.kodPunktu ?? null).toBeNull()
  })
})

describe('POST /api/zamowienie — walidacja', () => {
  it('nieistniejąca metoda dostawy jest odrzucana', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload)
    const wynik = await zloz(
      payload,
      daneZamowienia({ id: koszyk.id, sekret }, { dostawa: { klucz: 'teleportacja' } }),
    )
    expect(wynik.status).toBe(400)
    expect(wynik.tresc).toMatchObject({
      rodzaj: 'bledy',
      bledy: { 'dostawa.klucz': expect.any(String) },
    })
  })

  it('dostawa „wymaga punktu” bez kodu punktu jest odrzucana', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload)
    const wynik = await zloz(
      payload,
      daneZamowienia({ id: koszyk.id, sekret }, { dostawa: { klucz: 'paczkomat' } }),
    )
    expect(wynik.status).toBe(400)
    expect(wynik.tresc).toMatchObject({
      rodzaj: 'bledy',
      bledy: { 'dostawa.kodPunktu': expect.any(String) },
    })
  })

  it('błędne pola formularza zwracają komunikaty po polsku, bez szczegółów technicznych', async () => {
    const wynik = await zloz(payload, {
      ...daneZamowienia({ id: 1 }),
      email: 'nie-email',
      adres: { ...daneZamowienia({ id: 1 }).adres, kodPocztowy: '30001' },
      zgody: { regulamin: false },
    })
    expect(wynik.status).toBe(400)
    if (wynik.tresc.rodzaj !== 'bledy') throw new Error('oczekiwano błędów pól')
    expect(wynik.tresc.bledy.email).toBe('Podaj poprawny adres e-mail.')
    expect(wynik.tresc.bledy['adres.kodPocztowy']).toBe('Kod pocztowy w formacie 00-000.')
    expect(wynik.tresc.bledy['zgody.regulamin']).toMatch(/regulamin/)
  })

  it('niedostępny dostawca płatności jest odrzucany', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload)
    const wynik = await zloz(
      payload,
      daneZamowienia({ id: koszyk.id, sekret }, { platnosc: { dostawca: 'payu' } }),
    )
    expect(wynik.status).toBe(400)
    expect(wynik.tresc).toMatchObject({
      rodzaj: 'bledy',
      bledy: { 'platnosc.dostawca': expect.any(String) },
    })
  })

  it('brak klucza idempotencji jest odrzucany', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload)
    const { zlozZamowienieNaSerwerze } = await import('@/lib/zamowienie/skladanie')
    const wynik = await zlozZamowienieNaSerwerze(payload, {
      dane: daneZamowienia({ id: koszyk.id, sekret }),
      kluczIdempotencji: null,
      uzytkownik: null,
    })
    expect(wynik.status).toBe(400)
  })
})

describe('POST /api/zamowienie — koszyk i konto', () => {
  it('koszyk gościa ze złym sekretem albo bez sekretu: 404', async () => {
    const { koszyk } = await koszykGoscia(payload)
    const zly = await zloz(payload, daneZamowienia({ id: koszyk.id, sekret: 'a'.repeat(40) }))
    expect(zly.status).toBe(404)
    const bez = await zloz(payload, daneZamowienia({ id: koszyk.id }))
    expect(bez.status).toBe(404)
  })

  it('koszyk innego klienta: 404', async () => {
    const a = await nowyKlient(payload, 'a')
    const b = await nowyKlient(payload, 'b')
    const koszykB = await koszykKlienta(payload, b)
    const wynik = await zloz(payload, daneZamowienia({ id: koszykB.id }), { uzytkownik: a })
    expect(wynik.status).toBe(404)
  })

  it('zalogowany klient dostaje zamówienie przypisane do konta', async () => {
    const klient: User = await nowyKlient(payload, 'zalogowany')
    const koszyk = await koszykKlienta(payload, klient)
    const wynik = await zloz(payload, daneZamowienia({ id: koszyk.id }), { uzytkownik: klient })
    if (wynik.tresc.rodzaj !== 'instrukcja') throw new Error(JSON.stringify(wynik.tresc))
    const dok = await payload.findByID({
      collection: 'orders',
      id: wynik.tresc.zamowienie.id,
      depth: 0,
    })
    expect(dok.customer).toBe(klient.id)
  })

  it('zamówiony koszyk nie może być zamówiony drugi raz innym kluczem', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload)
    const pierwsze = await zloz(payload, daneZamowienia({ id: koszyk.id, sekret }))
    expect(pierwsze.status).toBe(201)
    const drugie = await zloz(payload, daneZamowienia({ id: koszyk.id, sekret }))
    expect(drugie.status).toBe(409)
  })
})

describe('POST /api/zamowienie — idempotencja', () => {
  it('ten sam klucz zwraca to samo zamówienie (po kolei i równolegle)', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload)
    const dane = daneZamowienia({ id: koszyk.id, sekret })
    const klucz = nowyKlucz()

    const rownolegle = await Promise.all([
      zloz(payload, dane, { klucz }),
      zloz(payload, dane, { klucz }),
      zloz(payload, dane, { klucz }),
    ])
    const ponowne = await zloz(payload, dane, { klucz })

    const id = new Set(
      [...rownolegle, ponowne].map((w) =>
        w.tresc.rodzaj === 'instrukcja' ? w.tresc.zamowienie.id : null,
      ),
    )
    expect(id.size).toBe(1)
    expect([...id][0]).not.toBeNull()

    const zamowienia = await payload.find({
      collection: 'orders',
      where: { kluczIdempotencji: { equals: klucz } },
      depth: 0,
    })
    expect(zamowienia.totalDocs).toBe(1)
    const transakcje = await payload.find({
      collection: 'transactions',
      where: { order: { equals: zamowienia.docs[0]!.id } },
      depth: 0,
    })
    expect(transakcje.totalDocs).toBe(1)
  })

  it('klucz użyty dla innego koszyka: 409', async () => {
    const klucz = nowyKlucz()
    const a = await koszykGoscia(payload)
    const b = await koszykGoscia(payload)
    expect(
      (await zloz(payload, daneZamowienia({ id: a.koszyk.id, sekret: a.sekret }), { klucz }))
        .status,
    ).toBe(201)
    expect(
      (await zloz(payload, daneZamowienia({ id: b.koszyk.id, sekret: b.sekret }), { klucz }))
        .status,
    ).toBe(409)
  })
})

describe('POST /api/zamowienie — jeden koszyk, jedno zamówienie', () => {
  it('równoległe żądania z różnymi kluczami: dokładnie jedno zamówienie z koszyka', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload)
    const dane = daneZamowienia({ id: koszyk.id, sekret })
    const wyniki = await Promise.all(Array.from({ length: 5 }, () => zloz(payload, dane)))
    const statusy = wyniki.map((w) => w.status).sort()
    expect(statusy).toEqual([201, 409, 409, 409, 409])
    const zamowienia = await payload.find({
      collection: 'orders',
      where: { koszyk: { equals: koszyk.id } },
      depth: 0,
    })
    expect(zamowienia.totalDocs).toBe(1)
  })

  it('błąd dostawcy przy starcie: zamówienie anulowane, koszyk wolny, ponowienie nowym kluczem działa', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload)
    const dane = daneZamowienia({ id: koszyk.id, sekret })
    const klucz = nowyKlucz()
    const awaria = vi
      .spyOn(dostawcaPrzelew, 'rozpocznij')
      .mockRejectedValueOnce(new Error('awaria bramki'))
    const pierwsze = await zloz(payload, dane, { klucz })
    awaria.mockRestore()
    expect(pierwsze.status).toBe(502)
    expect(pierwsze.tresc).toMatchObject({ rodzaj: 'blad' })
    expect(JSON.stringify(pierwsze.tresc)).not.toContain('awaria bramki')

    const anulowane = await payload.find({
      collection: 'orders',
      where: { kluczIdempotencji: { equals: klucz } },
      depth: 0,
    })
    expect(anulowane.docs[0]?.status).toBe('anulowane')
    expect((await payload.findByID({ collection: 'carts', id: koszyk.id })).purchasedAt ?? null).toBeNull()

    // Powtórka tym samym kluczem: czytelna odmowa (409), nie błąd dostawcy.
    expect((await zloz(payload, dane, { klucz })).status).toBe(409)
    // Nowy klucz: zamówienie powstaje.
    expect((await zloz(payload, dane)).status).toBe(201)
  })
})
