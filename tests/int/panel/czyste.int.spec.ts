// @vitest-environment node
/**
 * Czyste funkcje panelu: walidacje ustawień, kontrast akcentu, komórki CSV, dane pulpitu,
 * sprawdzenie danych administratora. Bez bazy.
 */
import { describe, expect, it } from 'vitest'

import { kontrast, tekstNaAkcencie } from '@/lib/sklep/kontrast'
import {
  BOM,
  dataCsv,
  komorkaCsv,
  kwotaCsv,
  poczatekDniaSklepu,
  zamowieniaDoCsv,
} from '@/panel/eksport/csv'
import { warunekEksportu } from '@/panel/endpointy'
import { sprawdzDaneAdministratora } from '@/panel/instalacja/administrator'
import {
  nastepnyKrok,
  opisListyDoRuchu,
  sumaPrzychodu,
  szacujFilament,
  zbudujKolejke,
} from '@/panel/pulpit/dane'
import { czyAdresLokalny } from '@/lib/bezpieczenstwo/srodowisko.mjs'
import { wplataZ } from '@/panel/pulpit/wplatyDoWyjasnienia'
import {
  walidujKodPocztowy,
  walidujKolor,
  walidujNip,
  walidujRachunek,
  walidujTelefon,
} from '@/panel/walidacje'
import { sprawdzPrzesylke } from '@/panel/zamowienie/przejscie'
import { walidujNumerPrzesylki } from '@/panel/zamowienie/przesylka'
import type { Order } from '@/payload-types'

const zamowienie = (zmiany: Partial<Order>): Order =>
  ({
    id: 1,
    numer: 'W-2026-0001',
    status: 'oplacone',
    amount: 13599,
    createdAt: '2026-12-10T10:00:00.000Z',
    updatedAt: '2026-12-10T10:00:00.000Z',
    ...zmiany,
  }) as Order

describe('walidacje ustawień sklepu', () => {
  it('NIP: przyjmuje poprawną sumę kontrolną, także z kreskami; odrzuca błędną', () => {
    expect(walidujNip('5260250274')).toBe(true)
    expect(walidujNip('526-025-02-74')).toBe(true)
    expect(walidujNip('')).toBe(true)
    expect(walidujNip('5260250275')).toEqual(expect.any(String))
    expect(walidujNip('123')).toEqual(expect.any(String))
    expect(walidujNip('0000000000')).toEqual(expect.any(String))
  })

  it('numer rachunku: 26 cyfr z poprawną sumą IBAN, ze spacjami i z PL; odrzuca błędny', () => {
    expect(walidujRachunek('PL61109010140000071219812874')).toBe(true)
    expect(walidujRachunek('61 1090 1014 0000 0712 1981 2874')).toBe(true)
    expect(walidujRachunek(null)).toBe(true)
    expect(walidujRachunek('PL61109010140000071219812875')).toEqual(expect.any(String))
    expect(walidujRachunek('6110901014000007121981287')).toEqual(expect.any(String))
    expect(walidujRachunek('DE61109010140000071219812874')).toEqual(expect.any(String))
  })

  it('telefon, kod pocztowy i kolor', () => {
    expect(walidujTelefon('+48 600 100 200')).toBe(true)
    expect(walidujTelefon('600-100-200')).toBe(true)
    expect(walidujTelefon('12345')).toEqual(expect.any(String))
    expect(walidujKodPocztowy('30-001')).toBe(true)
    expect(walidujKodPocztowy('30001')).toEqual(expect.any(String))
    expect(walidujKolor('#FF5B24')).toBe(true)
    expect(walidujKolor('#ff5b24')).toBe(true)
    expect(walidujKolor('czerwony')).toEqual(expect.any(String))
    expect(walidujKolor('#FFF')).toEqual(expect.any(String))
    expect(walidujKolor('')).toEqual(expect.any(String))
  })
})

describe('kontrast akcentu', () => {
  it('liczy kontrast WCAG i dobiera kolor tekstu z kontrastu', () => {
    expect(kontrast('#000000', '#FFFFFF')).toBeCloseTo(21, 1)
    expect(kontrast('#FFFFFF', '#FFFFFF')).toBe(1)
    expect(kontrast('zły', '#FFFFFF')).toBe(1)
    // Akcenty z docs/KIERUNEK.md: na kobalcie tekst biały, na pozostałych ciemny.
    expect(tekstNaAkcencie('#2F5BFF')).toMatchObject({ kolor: '#FFFFFF', wystarczajacy: true })
    expect(tekstNaAkcencie('#FFC421')).toMatchObject({ kolor: '#17181C', wystarczajacy: true })
    expect(tekstNaAkcencie('#FF5B24')).toMatchObject({ kolor: '#17181C', wystarczajacy: true })
  })

  it('ostrzega, gdy żaden tekst nie daje 4,5:1', () => {
    const sredni = tekstNaAkcencie('#757575')
    expect(sredni.kontrast).toBeLessThan(4.7)
    expect(tekstNaAkcencie('#7A7A7A').wystarczajacy).toBe(
      tekstNaAkcencie('#7A7A7A').kontrast >= 4.5,
    )
  })
})

describe('eksport CSV', () => {
  it('komórka zaczynająca się od znaku formuły dostaje apostrof', () => {
    expect(komorkaCsv('=SUMA(A1:A9)')).toBe('"\'=SUMA(A1:A9)"')
    expect(komorkaCsv('+1+1')).toBe('"\'+1+1"')
    expect(komorkaCsv('+48 600 100 200 +cmd')).toBe('"\'+48 600 100 200 +cmd"')
    // Sam numer telefonu z plusem to cyfry, nie formuła — zostaje bez apostrofu.
    expect(komorkaCsv('+48 600 100 200')).toBe('"+48 600 100 200"')
    expect(komorkaCsv('-1')).toBe('"\'-1"')
    expect(komorkaCsv('@cmd')).toBe('"\'@cmd"')
    expect(komorkaCsv('  =1+1')).toBe('"\'=1+1"')
    expect(komorkaCsv('zwykły tekst')).toBe('"zwykły tekst"')
  })

  it('cudzysłowy są podwajane, a nowe wiersze zamieniane na spację', () => {
    expect(komorkaCsv('Perun "Długi" Kowalski')).toBe('"Perun ""Długi"" Kowalski"')
    expect(komorkaCsv('wiersz 1\r\nwiersz 2')).toBe('"wiersz 1 wiersz 2"')
    expect(komorkaCsv('a;b')).toBe('"a;b"')
    expect(kwotaCsv(11900)).toBe('119,00')
    expect(kwotaCsv(null)).toBe('')
  })

  it('plik ma BOM, polskie nagłówki, średniki i CRLF; uwagi z formułą są unieszkodliwione', () => {
    const csv = zamowieniaDoCsv([
      zamowienie({
        uwagi: '=HYPERLINK("http://zly.example";"kliknij")',
        customerEmail: 'anna@test.local',
        shippingAddress: { firstName: '@Anna', lastName: 'Testowa' },
        items: [{ product: 1, quantity: 2, nazwa: 'Wazon', kolor: 'Terakota', rozmiar: '24 cm' }],
      }),
    ])
    expect(csv.startsWith(BOM)).toBe(true)
    const wiersze = csv.slice(BOM.length).split('\r\n')
    expect(wiersze[0]).toContain('"Numer";"Data złożenia";"Stan"')
    expect(wiersze[1]).toContain('"W-2026-0001"')
    expect(wiersze[1]).toContain('"Opłacone"')
    expect(wiersze[1]).toContain('"135,99"')
    expect(wiersze[1]).toContain('"\'=HYPERLINK(""http://zly.example"";""kliknij"")"')
    expect(wiersze[1]).toContain('"\'@Anna Testowa"')
    expect(wiersze[1]).not.toMatch(/;"=/)
  })

  it('filtr eksportu: sprawdza daty, kolejność i stan', () => {
    expect(warunekEksportu({})).toEqual({ ok: true, warunek: {} })
    expect(warunekEksportu({ od: '2026-12-01', do: '2026-12-31', status: 'oplacone' }).ok).toBe(
      true,
    )
    expect(warunekEksportu({ od: '12.12.2026' }).ok).toBe(false)
    expect(warunekEksportu({ od: '2026-12-31', do: '2026-12-01' }).ok).toBe(false)
    expect(warunekEksportu({ status: 'nieznany' }).ok).toBe(false)
    expect(warunekEksportu({ od: '2026-02-31' }).ok).toBe(false)
  })

  it('granice dni i daty w pliku liczą się w czasie polskim, niezależnie od strefy serwera', () => {
    // Zima: Polska = UTC+1, lato: UTC+2.
    expect(poczatekDniaSklepu('2026-12-01')?.toISOString()).toBe('2026-11-30T23:00:00.000Z')
    expect(poczatekDniaSklepu('2026-07-01')?.toISOString()).toBe('2026-06-30T22:00:00.000Z')
    // Dzień zmiany czasu (29 marca 2026) zaczyna się jeszcze zimą i trwa 23 godziny.
    expect(poczatekDniaSklepu('2026-03-29')?.toISOString()).toBe('2026-03-28T23:00:00.000Z')
    expect(poczatekDniaSklepu('2026-02-31')).toBeNull()
    expect(poczatekDniaSklepu('wczoraj')).toBeNull()

    expect(warunekEksportu({ od: '2026-03-29', do: '2026-03-29' })).toEqual({
      ok: true,
      warunek: {
        and: [
          { createdAt: { greater_than_equal: '2026-03-28T23:00:00.000Z' } },
          { createdAt: { less_than_equal: '2026-03-29T21:59:59.999Z' } },
        ],
      },
    })

    expect(dataCsv('2026-12-12T20:05:00.000Z')).toBe('2026-12-12 21:05')
    expect(dataCsv('2026-07-01T22:30:00.000Z')).toBe('2026-07-02 00:30')
    expect(dataCsv(null)).toBe('')
    expect(dataCsv('nie-data')).toBe('')
  })
})

describe('pulpit', () => {
  const pozycje = [
    { product: 7, quantity: 2, nazwa: 'Wazon', kolor: 'Terakota', rozmiar: '24 cm' },
    { product: 8, quantity: 1, nazwa: 'Podstawka', kolor: 'Terakota', rozmiar: null },
  ]

  it('następny krok pomija anulowanie', () => {
    expect(nastepnyKrok('oczekuje-na-platnosc')).toBe('oplacone')
    expect(nastepnyKrok('oplacone')).toBe('w-druku')
    expect(nastepnyKrok('w-druku')).toBe('wyslane')
    expect(nastepnyKrok('wyslane')).toBeNull()
    expect(nastepnyKrok('anulowane')).toBeNull()
  })

  it('kolejka grupuje pozycje według produktu, koloru i rozmiaru', () => {
    const kolejka = zbudujKolejke([
      zamowienie({ id: 1, items: pozycje }),
      zamowienie({ id: 2, items: [pozycje[0]!] }),
      zamowienie({ id: 3, status: 'w-druku', items: [pozycje[0]!] }),
    ])
    expect(kolejka).toHaveLength(2)
    expect(kolejka[0]).toMatchObject({ nazwa: 'Wazon', kolor: 'Terakota', doDruku: 4, wDruku: 2 })
    expect(kolejka[1]).toMatchObject({ nazwa: 'Podstawka', doDruku: 1, wDruku: 0 })
  })

  it('filament: waga produktu razy sztuki, tylko dla opłaconych; brak wagi jest policzony osobno', () => {
    const filament = szacujFilament(
      [
        zamowienie({ id: 1, items: pozycje }),
        zamowienie({ id: 3, status: 'w-druku', items: [pozycje[0]!] }),
      ],
      new Map([[7, 180]]),
    )
    expect(filament).toEqual([{ kolor: 'Terakota', gramy: 360, sztuk: 3, sztukBezWagi: 1 }])
  })

  it('przychód liczy zamówienia opłacone w okresie', () => {
    const teraz = new Date('2026-12-12T12:00:00.000Z')
    const zamowienia = [
      zamowienie({ amount: 10000, platnosc: { potwierdzonoO: '2026-12-11T12:00:00.000Z' } }),
      zamowienie({ amount: 5000, platnosc: { potwierdzonoO: '2026-11-20T12:00:00.000Z' } }),
    ]
    expect(sumaPrzychodu(zamowienia, 7, teraz)).toEqual({ dni: 7, kwotaGrosze: 10000, zamowien: 1 })
    expect(sumaPrzychodu(zamowienia, 30, teraz)).toEqual({
      dni: 30,
      kwotaGrosze: 15000,
      zamowien: 2,
    })
  })

  it('adres sklepu: localhost i pętla zwrotna to adres lokalny', () => {
    // Brak adresu ocenia `sprawdzAdres` (błąd „Brak NEXT_PUBLIC_SERVER_URL”), nie ta funkcja.
    expect(czyAdresLokalny('http://localhost:3210')).toBe(true)
    expect(czyAdresLokalny('http://127.0.0.1:3000')).toBe(true)
    expect(czyAdresLokalny('http://127.0.0.5')).toBe(true)
    expect(czyAdresLokalny('https://sklep.example.pl')).toBe(false)
  })

  it('płatność do wyjaśnienia: liczy się każda niepusta wartość pola', () => {
    const z = zamowienie({ customerEmail: 'anna@test.local' }) as Order & Record<string, unknown>
    expect(wplataZ(z, 'wplataDoWyjasnienia')).toBeNull()
    expect(
      wplataZ({ ...z, wplataDoWyjasnienia: false } as unknown as Order, 'wplataDoWyjasnienia'),
    ).toBeNull()
    expect(
      wplataZ({ ...z, wplataDoWyjasnienia: true } as unknown as Order, 'wplataDoWyjasnienia'),
    ).toMatchObject({
      numer: 'W-2026-0001',
      klient: 'anna@test.local',
      opis: null,
    })
    // Znacznik z audytu A-06 to data wpłaty w grupie: na pulpicie po polsku, nie jako ISO.
    expect(
      wplataZ(
        { ...z, wplataDoWyjasnienia: { otrzymanoO: '2026-12-12T13:05:00.000Z' } } as Order,
        'wplataDoWyjasnienia.otrzymanoO',
      ),
    ).toMatchObject({ opis: 'wpłata 12 gru, 14:05' })
    expect(wplataZ(z, 'wplataDoWyjasnienia.otrzymanoO')).toBeNull()
    expect(
      wplataZ(
        { ...z, platnosc: { doWyjasnienia: 'wpłata 12.12' } } as Order,
        'platnosc.doWyjasnienia',
      ),
    ).toMatchObject({ opis: 'wpłata 12.12' })
  })
})

describe('opis listy „Zamówienia do obsłużenia”', () => {
  it('mówi, skąd liczba: tylko zamówienia z ruchem sprzedawcy, bez czekających na płatność online', () => {
    // Pulpit z oceny: kafelki 36 czeka + 19 do druku = 55, a lista „z 51” — 4 płacone online.
    const opis = opisListyDoRuchu({ pokazane: 8, razem: 51, czekaOnline: 4 })
    expect(opis).toContain('8 najstarszych z 51')
    expect(opis).toContain('4 zamówienia opłacane online')
    expect(opisListyDoRuchu({ pokazane: 8, razem: 51, czekaOnline: 1 })).toContain(
      '1 zamówienie opłacane online',
    )
    expect(opisListyDoRuchu({ pokazane: 8, razem: 51, czekaOnline: 5 })).toContain(
      '5 zamówień opłacanych online',
    )
    expect(opisListyDoRuchu({ pokazane: 8, razem: 51, czekaOnline: 0 })).not.toContain('online')
  })

  it('wszystkie widać: bez zdania „Pokazuję”, ale z informacją o płatnościach online', () => {
    expect(opisListyDoRuchu({ pokazane: 3, razem: 3, czekaOnline: 0 })).toBeNull()
    const opis = opisListyDoRuchu({ pokazane: 3, razem: 3, czekaOnline: 2 })
    expect(opis).not.toContain('Pokazuję')
    expect(opis).toContain('2 zamówienia opłacane online')
  })
})

describe('dane wysyłki i administratora', () => {
  it('numer przesyłki: ograniczona długość i znaki', () => {
    expect(sprawdzPrzesylke({ przewoznik: 'InPost', numer: '6200 1234 5678' })).not.toHaveProperty(
      'blad',
    )
    expect(sprawdzPrzesylke({ przewoznik: undefined, numer: undefined })).not.toHaveProperty('blad')
    expect(sprawdzPrzesylke({ przewoznik: 'InPost', numer: 'x'.repeat(61) })).toHaveProperty('blad')
    expect(sprawdzPrzesylke({ przewoznik: '<script>', numer: '1' })).toHaveProperty('blad')
    expect(sprawdzPrzesylke({ przewoznik: 5, numer: '1' })).toHaveProperty('blad')
  })

  it('numer przesyłki: co najmniej 6 liter, cyfr lub myślników (spacje dozwolone, nie liczą się)', () => {
    expect(sprawdzPrzesylke({ przewoznik: 'DPD', numer: 'AB-123' })).toEqual({
      przewoznik: 'DPD',
      numer: 'AB-123',
    })
    expect(
      sprawdzPrzesylke({ przewoznik: null, numer: '620012345678901234567890' }),
    ).not.toHaveProperty('blad')
    const zaKrotki = sprawdzPrzesylke({ przewoznik: 'InPost', numer: 'abc' })
    expect(zaKrotki).toHaveProperty('blad', expect.stringContaining('6'))
    expect(sprawdzPrzesylke({ przewoznik: 'InPost', numer: 'AB 12 3' })).toHaveProperty('blad')
    expect(sprawdzPrzesylke({ przewoznik: 'InPost', numer: '12345/6' })).toHaveProperty('blad')
    expect(sprawdzPrzesylke({ przewoznik: 'InPost', numer: 'ABC_123' })).toHaveProperty('blad')
    // Przewoźnik zostaje przy dotychczasowej regule (np. „Poczta Polska (priorytet)”).
    expect(
      sprawdzPrzesylke({ przewoznik: 'Poczta Polska (priorytet)', numer: 'RR123456789PL' }),
    ).not.toHaveProperty('blad')
  })

  it('pole numeru przesyłki w kolekcji: ta sama reguła, stara wartość nie blokuje zapisu', () => {
    expect(walidujNumerPrzesylki('abc')).toEqual(expect.stringContaining('6'))
    expect(walidujNumerPrzesylki('AB-123')).toBe(true)
    expect(walidujNumerPrzesylki('')).toBe(true)
    expect(walidujNumerPrzesylki(null)).toBe(true)
    expect(walidujNumerPrzesylki('abc', { previousValue: 'abc' })).toBe(true)
  })

  it('administrator: poprawny e-mail i hasło co najmniej 12 znaków', () => {
    expect(sprawdzDaneAdministratora({ email: 'a@b.pl', haslo: 'dwanascie-zn' })).toBeNull()
    expect(sprawdzDaneAdministratora({ email: 'a@b.pl', haslo: 'za-krotkie' })).toEqual(
      expect.any(String),
    )
    expect(sprawdzDaneAdministratora({ email: 'bez-malpy', haslo: 'dwanascie-zn' })).toEqual(
      expect.any(String),
    )
    expect(sprawdzDaneAdministratora({ email: 'a@b.pl', haslo: ' dwanascie-zn ' })).toEqual(
      expect.any(String),
    )
  })
})
