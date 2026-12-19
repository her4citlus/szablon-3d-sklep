// @vitest-environment node
/**
 * E-mail kontaktowy sklepu: zasiew wpisuje `kontakt@example.com`, a na ten adres szły powiadomienia
 * o nowych zamówieniach i wpłatach po anulowaniu. Adres przykładowy (domeny zastrzeżone do przykładów
 * i testów) nie dostaje poczty — sklep zapisuje to w logu — a lista „Zanim wpuścisz klientów”
 * ostrzega o nim i o pustym adresie w punkcie „Dane sprzedawcy”.
 */
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { czyEmailPrzykladowy, wyslijDoSprzedawcy } from '@/lib/zamowienie/poczta'
import { zbudujListeKontrolna } from '@/panel/pulpit/listaKontrolna'
import type { Order } from '@/payload-types'

import { payloadTestowy } from '../../helpers/zamowienia'

describe('czyEmailPrzykladowy', () => {
  it.each([
    'kontakt@example.com',
    ' Kontakt@EXAMPLE.com ',
    'perun@sklep.example.org',
    'perun@example.net',
    'perun@sklep.test',
    'perun@komputer.local',
    'perun@sklep.example',
    'perun@sklep.invalid',
    'perun@localhost',
  ])('%s — przykładowy', (adres) => {
    expect(czyEmailPrzykladowy(adres)).toBe(true)
  })

  it.each(['perun@gmail.com', 'kontakt@examples.com', 'perun@myexample.com', 'perun@test.pl', ''])(
    '%s — nie przykładowy',
    (adres) => {
      expect(czyEmailPrzykladowy(adres)).toBe(false)
    },
  )

  it('null i undefined to nie adres przykładowy (brak adresu obsługuje osobny punkt)', () => {
    expect(czyEmailPrzykladowy(null)).toBe(false)
    expect(czyEmailPrzykladowy(undefined)).toBe(false)
  })
})

describe('wyslijDoSprzedawcy', () => {
  const zamowienie = { id: 1, numer: 'W-2026-0001', amount: 1000, items: [] } as unknown as Order

  function payloadZAdresem(email: string | null) {
    return {
      findGlobal: vi.fn().mockResolvedValue({ email }),
      sendEmail: vi.fn().mockResolvedValue(undefined),
      logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
    }
  }

  it('adres przykładowy: bez wysyłki, ostrzeżenie w logu', async () => {
    const p = payloadZAdresem('kontakt@example.com')
    await wyslijDoSprzedawcy(p as unknown as Payload, zamowienie, true)
    expect(p.sendEmail).not.toHaveBeenCalled()
    expect(p.logger.warn).toHaveBeenCalledTimes(1)
    expect(String(p.logger.warn.mock.calls[0]?.[0]?.msg)).toMatch(/przykładowy/)
  })

  it('własny adres: wysyłka', async () => {
    const p = payloadZAdresem('sprzedawca@gmail.com')
    await wyslijDoSprzedawcy(p as unknown as Payload, zamowienie, true)
    expect(p.sendEmail).toHaveBeenCalledTimes(1)
    expect(p.sendEmail.mock.calls[0]?.[0]?.to).toBe('sprzedawca@gmail.com')
  })

  it('brak adresu: bez wysyłki, błąd w logu (jak dotąd)', async () => {
    const p = payloadZAdresem(null)
    await wyslijDoSprzedawcy(p as unknown as Payload, zamowienie, true)
    expect(p.sendEmail).not.toHaveBeenCalled()
    expect(p.logger.error).toHaveBeenCalledTimes(1)
  })
})

describe('lista „Zanim wpuścisz klientów”: punkt „Dane sprzedawcy”', () => {
  let payload: Payload
  let adminId: number
  let przed: { email?: string | null; sprzedawca?: unknown }

  const SPRZEDAWCA = {
    nazwa: 'Warstwa Perun Kowalski',
    ulica: 'Długa 1',
    kodPocztowy: '30-001',
    miasto: 'Kraków',
  }

  beforeAll(async () => {
    payload = await payloadTestowy()
    const { docs } = await payload.find({
      collection: 'users',
      where: { roles: { contains: 'admin' } },
      limit: 1,
      overrideAccess: true,
    })
    adminId = docs[0]!.id
    przed = await payload.findGlobal({ slug: 'ustawienia-sklepu', depth: 0, overrideAccess: true })
  })

  afterAll(async () => {
    await payload.updateGlobal({
      slug: 'ustawienia-sklepu',
      data: { email: przed.email, sprzedawca: przed.sprzedawca as never },
      overrideAccess: true,
    })
  })

  async function punktSprzedawcy(email: string | null) {
    await payload.updateGlobal({
      slug: 'ustawienia-sklepu',
      data: { email, sprzedawca: SPRZEDAWCA },
      overrideAccess: true,
    })
    const lista = await zbudujListeKontrolna(payload, adminId)
    return lista.punkty.find((p) => p.klucz === 'sprzedawca')!
  }

  it('e-mail z zasiewu (example.com): do zrobienia, z wyjaśnieniem o powiadomieniach', async () => {
    const punkt = await punktSprzedawcy('kontakt@example.com')
    expect(punkt.stan).toBe('do-zrobienia')
    expect(punkt.opis).toMatch(/E-mail kontaktowy/)
    expect(punkt.opis).toMatch(/powiadomie/)
  })

  it('pusty e-mail: do zrobienia', async () => {
    const punkt = await punktSprzedawcy(null)
    expect(punkt.stan).toBe('do-zrobienia')
    expect(punkt.opis).toMatch(/E-mail kontaktowy/)
  })

  it('własny e-mail i pełne dane: gotowe', async () => {
    const punkt = await punktSprzedawcy('sprzedawca@gmail.com')
    expect(punkt.stan).toBe('gotowe')
    expect(punkt.opis).toMatch(/e-mail/)
  })
})
