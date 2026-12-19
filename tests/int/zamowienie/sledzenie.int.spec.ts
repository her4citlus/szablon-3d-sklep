/**
 * Odnośnik „Śledź przesyłkę” (`adresSledzenia`): przewoźnik rozpoznany po nazwie (wolny tekst
 * z panelu albo nazwa sposobu dostawy), numer bez spacji i zakodowany; nieznany przewoźnik albo
 * brak numeru = brak odnośnika. Plus e-mail o wysyłce i widok zamówienia klienta.
 */
import type { Payload } from 'payload'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { adresSledzenia, rozpoznajPrzewoznika } from '@/lib/sklep/sledzenie'
import { zapytajZamowienie } from '@/lib/zamowienie/zapytania'
import { wykonajPrzejscie } from '@/panel/zamowienie/przejscie'
import type { User } from '@/payload-types'
import { administrator, payloadTestowy, zamowienieGoscia } from '../../helpers/zamowienia'

describe('adres śledzenia', () => {
  it.each([
    ['InPost', 'https://inpost.pl/sledzenie-przesylek?number=620012345678'],
    ['dpd', 'https://tracktrace.dpd.com.pl/parcelDetails?typ=1&p1=620012345678'],
    [
      'DHL Parcel',
      'https://www.dhl.com/pl-pl/home/sledzenie-przesylek.html?tracking-id=620012345678',
    ],
    ['Poczta Polska', 'https://emonitoring.poczta-polska.pl/?numer=620012345678'],
    ['Pocztex', 'https://emonitoring.poczta-polska.pl/?numer=620012345678'],
    ['ORLEN Paczka', 'https://www.orlenpaczka.pl/sledz-paczke/?numer=620012345678'],
  ])('%s', (przewoznik, adres) => {
    expect(adresSledzenia({ przewoznik, numer: '6200 1234 5678' })).toBe(adres)
  })

  it('rozpoznaje nazwy z polskimi znakami i różną pisownią', () => {
    expect(rozpoznajPrzewoznika('  POCZTA  POLSKA  ')).toBe('poczta-polska')
    expect(rozpoznajPrzewoznika('Paczkomat InPost 24/7')).toBe('inpost')
    expect(rozpoznajPrzewoznika('Orlen paczka (dawniej Ruch)')).toBe('orlen-paczka')
    expect(rozpoznajPrzewoznika('GLS')).toBeNull()
    expect(rozpoznajPrzewoznika('')).toBeNull()
  })

  it('numer jest kodowany (nic nie dopisze parametrów do adresu przewoźnika)', () => {
    expect(adresSledzenia({ przewoznik: 'DPD', numer: 'AB-12&x=1#y' })).toBe(
      'https://tracktrace.dpd.com.pl/parcelDetails?typ=1&p1=AB-12%26x%3D1%23y',
    )
  })

  it('nieznany przewoźnik albo brak numeru: bez odnośnika', () => {
    expect(adresSledzenia({ przewoznik: 'GLS', numer: '123456789' })).toBeNull()
    expect(adresSledzenia({ przewoznik: 'InPost', numer: '' })).toBeNull()
    expect(adresSledzenia({ przewoznik: 'InPost', numer: null })).toBeNull()
    expect(adresSledzenia({})).toBeNull()
  })

  it('bez wpisanego przewoźnika podpowiada nazwa dostawy; wpisany ma pierwszeństwo', () => {
    expect(adresSledzenia({ numer: '123456', nazwaDostawy: 'InPost Paczkomat' })).toBe(
      'https://inpost.pl/sledzenie-przesylek?number=123456',
    )
    expect(
      adresSledzenia({ przewoznik: 'GLS', numer: '123456', nazwaDostawy: 'InPost Paczkomat' }),
    ).toBeNull()
  })
})

describe('odnośnik w e-mailu o wysyłce i w widoku zamówienia', () => {
  let payload: Payload
  let admin: User

  beforeAll(async () => {
    payload = await payloadTestowy()
    admin = await administrator(payload)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('„Wysłane” z InPostem: e-mail i strona zamówienia mają odnośnik śledzenia', async () => {
    const z = await zamowienieGoscia(payload)
    const przejdz = (na: string, przesylka?: { przewoznik: string; numer: string }) =>
      wykonajPrzejscie(payload, { zamowienieId: z.id, na, administrator: admin, przesylka })
    expect((await przejdz('oplacone')).ok).toBe(true)
    expect((await przejdz('w-druku')).ok).toBe(true)
    const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    expect((await przejdz('wyslane', { przewoznik: 'InPost', numer: '6200 1111 2222' })).ok).toBe(
      true,
    )
    const mail = wysylka.mock.calls
      .map(([o]) => o as { subject?: string; text?: string })
      .find((o) => String(o.subject).includes('zostało wysłane'))
    expect(mail?.text).toContain(
      'Śledź przesyłkę: https://inpost.pl/sledzenie-przesylek?number=620011112222',
    )

    const widok = await zapytajZamowienie(payload, z.id, { token: z.accessToken })
    expect(widok?.przesylka).toEqual({
      przewoznik: 'InPost',
      numer: '6200 1111 2222',
      adresSledzenia: 'https://inpost.pl/sledzenie-przesylek?number=620011112222',
    })
  })
})
