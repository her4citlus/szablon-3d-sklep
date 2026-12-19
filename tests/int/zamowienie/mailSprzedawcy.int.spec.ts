/**
 * E-mail do sprzedawcy o nowym zamówieniu: jedna wiadomość w chwili złożenia, na adres z Ustawień
 * sklepu („E-mail kontaktowy”). Numer, kwota, sposób płatności i dostawy, pozycje, link do panelu;
 * z danych klienta tylko imię i miasto. Błąd poczty nie blokuje zamówienia.
 */
import type { Payload, SendEmailOptions } from 'payload'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { koszykGoscia, daneZamowienia, payloadTestowy, zloz } from '../../helpers/zamowienia'

// Adres spoza domen przykładowych: na `@test.local` sklep celowo nic nie wysyła (`czyEmailPrzykladowy`).
// Poczta w testach nie wychodzi poza proces (`sendEmail` podmieniony).
const SPRZEDAWCA = 'sprzedawca@pracownia-warstwa.pl'

let payload: Payload
let poprzedniAdres: string | null | undefined

async function ustawAdresSklepu(email: string | null) {
  await payload.updateGlobal({
    slug: 'ustawienia-sklepu',
    data: { email },
    overrideAccess: true,
  })
}

beforeAll(async () => {
  payload = await payloadTestowy()
  const ustawienia = await payload.findGlobal({ slug: 'ustawienia-sklepu', overrideAccess: true })
  poprzedniAdres = ustawienia.email
  await ustawAdresSklepu(SPRZEDAWCA)
})

afterAll(async () => {
  await ustawAdresSklepu(poprzedniAdres ?? null)
})

afterEach(() => {
  vi.restoreAllMocks()
})

type Opcje = SendEmailOptions & { to?: unknown; subject?: unknown; text?: unknown }
const doSprzedawcy = (wysylka: { mock: { calls: unknown[][] } }): Opcje[] =>
  wysylka.mock.calls.map(([o]) => o as Opcje).filter((o) => o.to === SPRZEDAWCA)

async function zlozZamowienie(dostawca: 'przelew' | 'testowy') {
  const { koszyk, sekret } = await koszykGoscia(payload)
  return zloz(payload, daneZamowienia({ id: koszyk.id, sekret }, { platnosc: { dostawca } }))
}

describe('e-mail do sprzedawcy o nowym zamówieniu', () => {
  it('przelew: numer, kwota, płatność „czeka na wpłatę”, dostawa, pozycje i link do panelu', async () => {
    const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    const wynik = await zlozZamowienie('przelew')
    expect(wynik.status).toBe(201)
    if (wynik.tresc.rodzaj !== 'instrukcja') throw new Error('oczekiwano instrukcji przelewu')
    const { id, numer } = wynik.tresc.zamowienie

    const maile = doSprzedawcy(wysylka)
    expect(maile).toHaveLength(1)
    expect(String(maile[0]!.subject)).toContain(String(numer))
    // formatujCene wstawia twardą spację przed „zł”.
    const tresc = String(maile[0]!.text).replace(/ /g, ' ')
    expect(tresc).toContain('135,99 zł')
    expect(tresc).toContain('Przelew lub BLIK na telefon')
    expect(tresc).toMatch(/czeka na wpłatę/i)
    expect(tresc).toContain('InPost Paczkomat')
    expect(tresc).toContain('KRA01M')
    expect(tresc).toContain('Wazon Spirala (Musztarda, 24 cm) × 1')
    expect(tresc).toContain(`/admin/collections/orders/${id}`)
    expect(tresc).toContain('Anna')
    expect(tresc).toContain('Kraków')

    // Klient nadal dostaje swoje potwierdzenie.
    expect(wysylka.mock.calls.some(([o]) => (o as Opcje).to === 'kupujacy@test.local')).toBe(true)
  })

  it('tylko imię i miasto klienta: bez nazwiska, ulicy, telefonu i adresu e-mail', async () => {
    const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    await zlozZamowienie('przelew')
    const maile = doSprzedawcy(wysylka)
    expect(maile).toHaveLength(1)
    const tresc = String(maile[0]!.text)
    expect(tresc).not.toContain('Testowa')
    expect(tresc).not.toContain('Długa')
    expect(tresc).not.toContain('600 100 200')
    expect(tresc).not.toContain('kupujacy@test.local')
  })

  it('płatność online: jedna wiadomość przy złożeniu, z informacją, że stan zmieni się sam', async () => {
    const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    const wynik = await zlozZamowienie('testowy')
    expect(wynik.status).toBe(201)
    const maile = doSprzedawcy(wysylka)
    expect(maile).toHaveLength(1)
    const tresc = String(maile[0]!.text)
    expect(tresc).toContain('Płatność testowa')
    expect(tresc).toMatch(/operator płatności/i)
    expect(tresc).not.toMatch(/czeka na wpłatę na Twoje konto/i)
  })

  it('awaria poczty przy e-mailu do sprzedawcy: zamówienie powstaje, błąd trafia do logu', async () => {
    vi.spyOn(payload, 'sendEmail').mockImplementation(async (o) => {
      if ((o as Opcje).to === SPRZEDAWCA) throw new Error('serwer SMTP nie odpowiada')
      return undefined
    })
    const log = vi.spyOn(payload.logger, 'error')
    const przed = await payload.count({ collection: 'orders', overrideAccess: true })

    const wynik = await zlozZamowienie('przelew')
    expect(wynik.status).toBe(201)
    const po = await payload.count({ collection: 'orders', overrideAccess: true })
    expect(po.totalDocs).toBe(przed.totalDocs + 1)
    expect(log).toHaveBeenCalled()
  })

  it('brak adresu sklepu w Ustawieniach: zamówienie powstaje, w logu prośba o uzupełnienie', async () => {
    await ustawAdresSklepu(null)
    try {
      const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
      const log = vi.spyOn(payload.logger, 'error')
      const wynik = await zlozZamowienie('przelew')
      expect(wynik.status).toBe(201)
      expect(doSprzedawcy(wysylka)).toHaveLength(0)
      expect(log.mock.calls.some(([w]) => JSON.stringify(w).includes('E-mail kontaktowy'))).toBe(
        true,
      )
    } finally {
      await ustawAdresSklepu(SPRZEDAWCA)
    }
  })
})
