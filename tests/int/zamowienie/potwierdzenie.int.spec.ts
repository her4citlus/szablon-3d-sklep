// @vitest-environment node
/**
 * E-mail po złożeniu zamówienia jako potwierdzenie umowy (art. 21 u.p.k.): nazwa sklepu
 * z Ustawień, Reply-To z e-mailem kontaktowym, treść zamówienia, dane sprzedawcy, pouczenie
 * o odstąpieniu i odnośniki do dokumentów. Wysyłka to atrapa (`vi.spyOn`) — nic nie wychodzi.
 */
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { adresOdpowiedzi, naglowkiSklepu } from '@/lib/poczta/sklep'
import { wyslijPoZlozeniu } from '@/lib/zamowienie/poczta'
import type { UstawieniaSklepu } from '@/payload-types'
import { DANE_PRZELEWU_TESTOWE, payloadTestowy, zamowienieGoscia } from '../../helpers/zamowienia'

const NAZWA = 'Pracownia Próbna'
const EMAIL = 'kontakt@pracownia-probna.pl'

let payload: Payload
let poprzednie: Pick<UstawieniaSklepu, 'nazwa' | 'email'>

beforeAll(async () => {
  payload = await payloadTestowy()
  const u = await payload.findGlobal({ slug: 'ustawienia-sklepu', overrideAccess: true })
  poprzednie = { nazwa: u.nazwa, email: u.email }
  await payload.updateGlobal({
    slug: 'ustawienia-sklepu',
    data: { nazwa: NAZWA, email: EMAIL },
    overrideAccess: true,
  })
})

afterAll(async () => {
  await payload.updateGlobal({ slug: 'ustawienia-sklepu', data: poprzednie, overrideAccess: true })
  vi.restoreAllMocks()
})

describe('naglowkiSklepu i adresOdpowiedzi', () => {
  it('nazwa w cudzysłowie bez znaków łamiących nagłówek, Reply-To tylko z poprawnym adresem', () => {
    const naglowki = naglowkiSklepu({ nazwa: 'Zły "sklep"\r\nBcc: x@y.pl', odpowiedzDo: EMAIL })
    expect(naglowki.from).toMatch(/^"Zły sklepBcc: x@y.pl" <[^<>]+>$/)
    expect(naglowki.replyTo).toBe(EMAIL)
    expect(naglowkiSklepu({ nazwa: NAZWA, odpowiedzDo: null })).not.toHaveProperty('replyTo')
  })

  it('odrzuca adres przykładowy, pusty i z dopisanym drugim odbiorcą', () => {
    expect(adresOdpowiedzi('kontakt@example.com')).toBeNull()
    expect(adresOdpowiedzi('')).toBeNull()
    expect(adresOdpowiedzi('a@b.pl, c@d.pl')).toBeNull()
    expect(adresOdpowiedzi(` ${EMAIL} `)).toBe(EMAIL)
  })
})

describe('wyslijPoZlozeniu — potwierdzenie zamówienia', () => {
  it('nazwa z Ustawień, Reply-To, pouczenie i odnośniki, bez pustych miejsc', async () => {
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

    const wiadomosc = wysylka.mock.calls.at(-1)?.[0] as {
      from: string
      replyTo?: string
      subject: string
      text: string
    }
    wysylka.mockRestore()

    expect(wiadomosc.subject).toBe(`Potwierdzenie zamówienia ${zamowienie.numer} — ${NAZWA}`)
    expect(wiadomosc.from.startsWith(`"${NAZWA}" <`)).toBe(true)
    expect(wiadomosc.replyTo).toBe(EMAIL)

    const tekst = wiadomosc.text
    expect(tekst).toContain(`potwierdzamy przyjęcie zamówienia ${zamowienie.numer}`)
    expect(tekst).toContain('zawieramy z Tobą umowę sprzedaży')
    expect(tekst).toContain('Wazon Spirala')
    expect(tekst).toMatch(/Razem: 135,99\s+zł/)
    expect(tekst).toContain('Wpłać w ciągu 7 dni od złożenia zamówienia.')
    expect(tekst).toContain('Sprzedawca')
    expect(tekst).toContain('Prawo odstąpienia od umowy')
    expect(tekst).toContain('/regulamin')
    expect(tekst).toContain('/zwroty')
    expect(tekst).toContain('/formularz-odstapienia')
    expect(tekst).toContain(`wyślesz oświadczenie na adres ${EMAIL}`)
    expect(tekst.trimEnd().endsWith(NAZWA)).toBe(true)
    expect(tekst).not.toMatch(/undefined|null|r\.\./)
  })
})
