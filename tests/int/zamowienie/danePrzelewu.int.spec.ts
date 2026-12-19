// @vitest-environment node
/**
 * Przelew bez danych do wpłaty: sklep nie oferuje przelewu (lista dostawców i walidacja przy
 * składaniu zamówienia), dopóki w ustawieniach nie ma odbiorcy z numerem rachunku albo telefonu BLIK.
 */
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { wyslijPoZlozeniu } from '@/lib/zamowienie/poczta'
import { listaDostawcowDoZamowienia } from '@/lib/zamowienie/zapytania'
import { zbudujListeKontrolna } from '@/panel/pulpit/listaKontrolna'
import { czyDanePrzelewuKompletne } from '@/platnosci/przelew'
import type { UstawieniaSklepu } from '@/payload-types'
import {
  DANE_PRZELEWU_TESTOWE,
  administrator,
  daneZamowienia,
  koszykGoscia,
  payloadTestowy,
  zamowienieGoscia,
  zloz,
} from '../../helpers/zamowienia'

let payload: Payload
let poprzednie: UstawieniaSklepu['platnosci']

const ustawPlatnosci = (platnosci: UstawieniaSklepu['platnosci']) =>
  payload.updateGlobal({ slug: 'ustawienia-sklepu', data: { platnosci }, overrideAccess: true })

const BEZ_DANYCH = { odbiorca: '', numerRachunku: '', telefonBlik: '', dopisek: '' }

beforeAll(async () => {
  payload = await payloadTestowy()
  const ustawienia = await payload.findGlobal({ slug: 'ustawienia-sklepu', overrideAccess: true })
  poprzednie = ustawienia.platnosci
})

afterAll(async () => {
  await ustawPlatnosci(poprzednie ?? DANE_PRZELEWU_TESTOWE)
})

describe('czyDanePrzelewuKompletne', () => {
  it('odbiorca z numerem rachunku albo sam telefon BLIK wystarczą', () => {
    expect(czyDanePrzelewuKompletne({ odbiorca: 'Sklep', numerRachunku: 'PL04 0000' })).toBe(true)
    expect(czyDanePrzelewuKompletne({ telefonBlik: '600 100 200' })).toBe(true)
  })

  it('brak danych, same spacje, sam odbiorca albo sam rachunek nie wystarczą', () => {
    expect(czyDanePrzelewuKompletne(null)).toBe(false)
    expect(czyDanePrzelewuKompletne(undefined)).toBe(false)
    expect(czyDanePrzelewuKompletne({})).toBe(false)
    expect(
      czyDanePrzelewuKompletne({ odbiorca: '  ', numerRachunku: ' ', telefonBlik: '\t' }),
    ).toBe(false)
    expect(czyDanePrzelewuKompletne({ odbiorca: 'Sklep' })).toBe(false)
    expect(czyDanePrzelewuKompletne({ numerRachunku: 'PL04 0000' })).toBe(false)
    expect(czyDanePrzelewuKompletne({ dopisek: 'Wysyłamy po wpłacie' })).toBe(false)
  })
})

describe('przelew bez danych do wpłaty', () => {
  it('nie ma go na liście dostawców formularza; z danymi jest', async () => {
    await ustawPlatnosci(BEZ_DANYCH)
    expect((await listaDostawcowDoZamowienia(payload)).map((d) => d.id)).not.toContain('przelew')

    await ustawPlatnosci({ ...BEZ_DANYCH, telefonBlik: '+48 600 000 000' })
    expect((await listaDostawcowDoZamowienia(payload)).map((d) => d.id)).toContain('przelew')

    await ustawPlatnosci(DANE_PRZELEWU_TESTOWE)
    expect((await listaDostawcowDoZamowienia(payload)).map((d) => d.id)).toContain('przelew')
  })

  it('serwer odrzuca zamówienie przelewem (błąd pola), nie tworzy zamówienia i nie zajmuje koszyka', async () => {
    await ustawPlatnosci(BEZ_DANYCH)
    const { koszyk, sekret } = await koszykGoscia(payload)
    const przed = await payload.count({ collection: 'orders', overrideAccess: true })

    const wynik = await zloz(payload, daneZamowienia({ id: koszyk.id, sekret }))

    expect(wynik.status).toBe(400)
    expect(wynik.tresc).toMatchObject({
      rodzaj: 'bledy',
      bledy: { 'platnosc.dostawca': expect.any(String) },
    })
    expect((await payload.count({ collection: 'orders', overrideAccess: true })).totalDocs).toBe(
      przed.totalDocs,
    )
    const poProbie = await payload.findByID({ collection: 'carts', id: koszyk.id, depth: 0 })
    expect(poProbie.purchasedAt ?? null).toBeNull()
  })

  it('płatność online działa dalej, gdy przelew jest niedostępny', async () => {
    await ustawPlatnosci(BEZ_DANYCH)
    const { koszyk, sekret } = await koszykGoscia(payload)
    const wynik = await zloz(
      payload,
      daneZamowienia({ id: koszyk.id, sekret }, { platnosc: { dostawca: 'testowy' } }),
    )
    expect(wynik.status).toBe(201)
    expect(wynik.tresc.rodzaj).toBe('przekierowanie')
  })

  it('lista kontrolna: punkt „przelew” do zrobienia bez danych, gotowy z samym BLIK-iem', async () => {
    const admin = await administrator(payload)
    await ustawPlatnosci(BEZ_DANYCH)
    const bez = await zbudujListeKontrolna(payload, admin.id)
    const punktBez = bez.punkty.find((p) => p.klucz === 'przelew')
    expect(punktBez?.stan).toBe('do-zrobienia')
    expect(punktBez?.opis).toMatch(/nie pokazuje/)

    await ustawPlatnosci({ ...BEZ_DANYCH, telefonBlik: '+48 600 000 000' })
    const zBlik = await zbudujListeKontrolna(payload, admin.id)
    expect(zBlik.punkty.find((p) => p.klucz === 'przelew')?.stan).toBe('gotowe')
  })
})

describe('e-mail po złożeniu zamówienia przelewem', () => {
  it('z danymi: odbiorca, rachunek i tytuł; bez danych (stare zamówienie): prośba o kontakt zamiast pustej sekcji', async () => {
    await ustawPlatnosci(DANE_PRZELEWU_TESTOWE)
    const zamowienie = await zamowienieGoscia(payload)
    const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)

    await wyslijPoZlozeniu(payload, zamowienie, {
      odbiorca: DANE_PRZELEWU_TESTOWE.odbiorca,
      numerRachunku: 'PL04 0000 0000 0000 0000 0000 0000',
      tytul: zamowienie.numer ?? '',
      kwotaGrosze: 13599,
      waluta: 'PLN',
      telefonBlik: null,
      dopisek: null,
    })
    const zDanymi = String(wysylka.mock.calls.at(-1)?.[0]?.text)
    expect(zDanymi).toContain('Dane do przelewu:')
    expect(zDanymi).toContain('Numer rachunku: PL04 0000')

    await wyslijPoZlozeniu(payload, zamowienie, {
      odbiorca: null,
      numerRachunku: null,
      tytul: zamowienie.numer ?? '',
      kwotaGrosze: 13599,
      waluta: 'PLN',
      telefonBlik: null,
      dopisek: null,
    })
    const bezDanych = String(wysylka.mock.calls.at(-1)?.[0]?.text)
    expect(bezDanych).not.toContain('Dane do przelewu:')
    expect(bezDanych).toMatch(/odpisz na tę wiadomość/i)
    wysylka.mockRestore()
  })
})
