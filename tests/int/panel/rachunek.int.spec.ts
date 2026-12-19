// @vitest-environment node
/**
 * Rachunek do druku (`/admin/rachunek/:id`): elementy rachunku (numer, daty, sprzedawca, nabywca,
 * pozycje, dostawa, suma, sposób płatności), uwagi tylko na ekran, brak danych zamówienia dla gościa
 * i klienta. Plik `.ts` (wzorzec testów), więc bez JSX — komponenty przez `createElement`.
 */
import type { Payload } from 'payload'
import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('@payloadcms/ui', () => ({
  Button: ({ children }: { children: ReactNode }) =>
    createElement('button', { type: 'button' }, children),
}))

import { pobierzRachunek, zbudujRachunek } from '@/panel/rachunek/dane'
import { Rachunek } from '@/panel/rachunek/Rachunek'
import type { Order, User } from '@/payload-types'
import {
  administrator,
  nowyKlient,
  payloadTestowy,
  zamowienieGoscia,
} from '../../helpers/zamowienia'

const TERAZ = new Date('2026-12-14T12:00:00.000Z')

const zamowienie = (zmiany: Partial<Order> = {}): Order =>
  ({
    id: 7,
    numer: 'W-2026-0007',
    status: 'oplacone',
    createdAt: '2026-12-10T10:00:00.000Z',
    updatedAt: '2026-12-10T10:00:00.000Z',
    amount: 25_300,
    kwotaPozycji: 23_800,
    kwotaDostawy: 1_500,
    customerEmail: 'perun@example.com',
    shippingAddress: {
      firstName: 'Perun',
      lastName: 'Kowalski',
      addressLine1: 'Długa 1',
      postalCode: '00-001',
      city: 'Warszawa',
    },
    dostawa: { nazwa: 'Paczkomat InPost', kodPunktu: 'WAW01' },
    platnosc: { dostawca: 'przelew', potwierdzonoO: '2026-12-11T09:00:00.000Z' },
    items: [
      {
        id: 'a',
        product: 1,
        quantity: 2,
        nazwa: 'Wazon Spirala',
        kolor: 'Czarny',
        rozmiar: '24 cm',
        cenaJednostkowa: 11_900,
        wartosc: 23_800,
      },
    ],
    ...zmiany,
  }) as Order

const ustawienia = {
  sprzedawca: { nazwa: 'Anna Nowak', ulica: 'Krótka 2', kodPocztowy: '30-001', miasto: 'Kraków' },
  bezFirmy: { wlaczone: true, limitKwartalnyGroszy: 1_081_350 },
}

describe('zbudujRachunek', () => {
  it('ma elementy rachunku: numer z zamówienia, daty, strony, pozycje, dostawę, sumę i płatność', () => {
    const r = zbudujRachunek(zamowienie(), ustawienia, TERAZ)
    expect(r).toMatchObject({
      numer: 'W-2026-0007',
      dataWystawienia: TERAZ.toISOString(),
      dataSprzedazy: '2026-12-11T09:00:00.000Z',
      sprzedawca: { nazwa: 'Anna Nowak', nip: null, adres: ['Krótka 2', '30-001 Kraków'] },
      nabywca: {
        nazwa: 'Perun Kowalski',
        adres: ['Długa 1', '00-001 Warszawa'],
        email: 'perun@example.com',
      },
      dostawa: { nazwa: 'Paczkomat InPost', kwotaGrosze: 1_500 },
      sumaGrosze: 25_300,
      sposobPlatnosci: 'Przelew lub BLIK na telefon',
      zaplacono: true,
      bezFirmy: true,
      uwagi: [],
    })
    expect(r.pozycje).toEqual([
      {
        klucz: 'a',
        nazwa: 'Wazon Spirala',
        opis: 'kolor: Czarny, rozmiar: 24 cm',
        ilosc: 2,
        cenaGrosze: 11_900,
        wartoscGrosze: 23_800,
      },
    ])
  })

  it('braki danych sprzedawcy i nieopłacone zamówienie dają uwagi na ekran', () => {
    const r = zbudujRachunek(
      zamowienie({ status: 'oczekuje-na-platnosc', platnosc: { dostawca: 'przelew' } }),
      { sprzedawca: {}, bezFirmy: { wlaczone: false } },
      TERAZ,
    )
    expect(r.zaplacono).toBe(false)
    expect(r.bezFirmy).toBe(false)
    expect(r.uwagi).toHaveLength(3)
    expect(r.uwagi.join(' ')).toMatch(/nie jest opłacone/)
  })
})

describe('dostęp do rachunku', () => {
  let payload: Payload
  let admin: User
  let klient: User
  let z: Order

  beforeAll(async () => {
    payload = await payloadTestowy()
    admin = await administrator(payload)
    klient = await nowyKlient(payload, 'rachunek')
    z = await zamowienieGoscia(payload)
  })

  const widok = async (user: User | null, id: string) =>
    renderToStaticMarkup(
      await Rachunek({ payload, user, params: Promise.resolve({ segments: ['rachunek', id] }) }),
    )

  it('pobierzRachunek: null dla gościa, klienta i złego identyfikatora; dane dla administratora', async () => {
    expect(await pobierzRachunek(payload, null, String(z.id))).toBeNull()
    expect(await pobierzRachunek(payload, klient, String(z.id))).toBeNull()
    expect(await pobierzRachunek(payload, admin, '../1')).toBeNull()
    expect(await pobierzRachunek(payload, admin, '999999999')).toBeNull()
    const r = await pobierzRachunek(payload, admin, String(z.id))
    expect(r?.numer).toBe(z.numer)
    expect(r?.sumaGrosze).toBe(z.amount)
  })

  it('widok: gość i klient widzą tylko komunikat, bez danych zamówienia', async () => {
    for (const kto of [null, klient]) {
      const html = await widok(kto, String(z.id))
      expect(html).toContain('tylko dla administratora')
      expect(html).not.toContain(z.numer ?? '—')
      expect(html).not.toContain(z.customerEmail ?? '—')
      expect(html).not.toContain('Rachunek nr')
    }
  })

  it('widok: administrator widzi rachunek, dopisek „wzór” jest w części tylko na ekran', async () => {
    const html = await widok(admin, String(z.id))
    expect(html).toContain(`Rachunek nr ${z.numer}`)
    expect(html).toContain('Drukuj / zapisz jako PDF')
    expect(html).toMatch(/sklep-rachunek__ekran[^]*nie porada prawna[^]*sklep-rachunek__dokument/)
    const dokument = html.slice(html.indexOf('sklep-rachunek__dokument'))
    expect(dokument).not.toContain('porada prawna')
  })
})
