// @vitest-environment node
/**
 * Dostawca `przelew`: zamówienie zostaje nieopłacone, dopóki administrator go nie oznaczy;
 * klient nie może go oznaczyć; stan zmienia tylko przejście panelu (warunkowy UPDATE).
 */
import type { Payload } from 'payload'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { zapytajZamowienie } from '@/lib/zamowienie/zapytania'
import { wykonajPrzejscie } from '@/panel/zamowienie/przejscie'
import type { User } from '@/payload-types'
import {
  administrator,
  nowyKlient,
  payloadTestowy,
  zamowienieGoscia,
} from '../../helpers/zamowienia'

let payload: Payload
let admin: User

beforeAll(async () => {
  payload = await payloadTestowy()
  admin = await administrator(payload)
})

describe('przelew — oznaczanie opłacenia', () => {
  it('zamówienie przelewem czeka na płatność i pokazuje instrukcję z danymi z ustawień', async () => {
    await payload.updateGlobal({
      slug: 'ustawienia-sklepu',
      data: {
        platnosci: {
          odbiorca: 'Warstwa Perun Kowalski',
          numerRachunku: 'PL61109010140000071219812874',
          telefonBlik: '+48 600 100 200',
          dopisek: 'Wysyłamy po zaksięgowaniu wpłaty.',
        },
      },
      overrideAccess: true,
    })
    const z = await zamowienieGoscia(payload)
    expect(z.status).toBe('oczekuje-na-platnosc')
    const widok = await zapytajZamowienie(payload, z.id, { token: z.accessToken })
    expect(widok?.platnosc.oplacone).toBe(false)
    expect(widok?.instrukcjaPrzelewu).toEqual({
      odbiorca: 'Warstwa Perun Kowalski',
      numerRachunku: 'PL61 1090 1014 0000 0712 1981 2874',
      tytul: z.numer,
      kwotaGrosze: 13599,
      waluta: 'PLN',
      telefonBlik: '+48 600 100 200',
      dopisek: 'Wysyłamy po zaksięgowaniu wpłaty.',
    })
  })

  it('klient (także właściciel) nie może oznaczyć zamówienia jako opłacone', async () => {
    const klient = await nowyKlient(payload, 'wlasciciel')
    const z = await zamowienieGoscia(payload)
    await payload.update({
      collection: 'orders',
      id: z.id,
      data: { customer: klient.id },
      overrideAccess: true,
    })
    await expect(
      payload.update({
        collection: 'orders',
        id: z.id,
        data: { status: 'oplacone' },
        overrideAccess: false,
        user: klient,
      }),
    ).rejects.toThrow()
    expect((await payload.findByID({ collection: 'orders', id: z.id })).status).toBe(
      'oczekuje-na-platnosc',
    )
  })

  it('kod serwera bez użytkownika też nie zmieni statusu z pominięciem administratora', async () => {
    const z = await zamowienieGoscia(payload)
    await expect(
      payload.update({
        collection: 'orders',
        id: z.id,
        data: { status: 'oplacone' },
        overrideAccess: true,
      }),
    ).rejects.toThrow(/administrator/)
  })

  it('zapis z prawami administratora (bez overrideAccess) nie zmienia stanu', async () => {
    const z = await zamowienieGoscia(payload)
    const po = await payload.update({
      collection: 'orders',
      id: z.id,
      data: { status: 'oplacone' },
      overrideAccess: false,
      user: admin,
      depth: 0,
    })
    expect(po.status).toBe('oczekuje-na-platnosc')
    expect(po.historia ?? []).toHaveLength(0)
  })

  it('administrator oznacza opłacenie: zapisuje kto i kiedy, transakcja „succeeded”, e-mail do klienta', async () => {
    const z = await zamowienieGoscia(payload)
    const wysylka = vi.spyOn(payload, 'sendEmail')
    const wynik = await wykonajPrzejscie(payload, {
      zamowienieId: z.id,
      na: 'oplacone',
      administrator: admin,
    })
    expect(wynik.ok).toBe(true)
    const po = await payload.findByID({ collection: 'orders', id: z.id, depth: 0 })
    expect(po.status).toBe('oplacone')
    expect(po.platnosc?.sposobPotwierdzenia).toBe('recznie')
    expect(po.platnosc?.potwierdzil).toBe(admin.id)
    expect(po.platnosc?.potwierdzonoO).toBeTruthy()
    const t = await payload.find({
      collection: 'transactions',
      where: { order: { equals: z.id } },
      depth: 0,
    })
    expect(t.docs[0]?.status).toBe('succeeded')
    expect(wysylka.mock.calls.some(([w]) => String(w.subject).includes('przyjęta'))).toBe(true)
    wysylka.mockRestore()
  })

  it('administrator nie przeskoczy płatności ani nie cofnie wysłanego zamówienia', async () => {
    const z = await zamowienieGoscia(payload)
    const przejdz = async (na: string) =>
      (await wykonajPrzejscie(payload, { zamowienieId: z.id, na, administrator: admin })).status
    expect(await przejdz('w-druku')).toBe(409)
    expect(await przejdz('oplacone')).toBe(200)
    expect(await przejdz('w-druku')).toBe(200)
    expect(await przejdz('wyslane')).toBe(200)
    expect(await przejdz('oczekuje-na-platnosc')).toBe(409)
    expect((await payload.findByID({ collection: 'orders', id: z.id })).status).toBe('wyslane')
  })

  it('numer zamówienia jest nadany przy tworzeniu i nie zmienia się przy edycji', async () => {
    const z = await zamowienieGoscia(payload)
    const po = await payload.update({
      collection: 'orders',
      id: z.id,
      data: { numer: 'W-1999-0001' },
      overrideAccess: false,
      user: admin,
    })
    expect(po.numer).toBe(z.numer)
  })
})
