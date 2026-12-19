// @vitest-environment node
/**
 * Czyste funkcje witryny z etapu B: formularz zamówienia (dane dla API, błędy na pola, klucz
 * idempotencji), koszyk już zamówiony, akcent własny, kolor „chwilowo brak”, dane sprzedawcy.
 * Bez bazy i bez serwera.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  adresOstatniegoZamowienia,
  zapamietajOstatnieZamowienie,
  zapomnijOstatnieZamowienie,
} from '@/components/sklep/zamowienie/ostatnieZamowienie'
import { AKCENT_WLASNY, akcentStrony } from '@/lib/sklep/akcent'
import { BIEL, TUSZ } from '@/lib/sklep/kontrast'
import {
  czyKoszykZamowieniaWrocil,
  koszykZamowiony,
  pozycjeKoszyka,
  stanKoszyka,
} from '@/lib/sklep/koszyk'
import { adresPoczty, adresSprzedawcy, adresTelefonu, daneSprzedawcy } from '@/lib/sklep/sprzedawca'
import type { Dostawa, Sprzedawca } from '@/lib/sklep/typy'
import { kolorNaPoczatek } from '@/lib/sklep/wybor'
import {
  BRAK_PUNKTU,
  bezpiecznyAdresPlatnosci,
  bezpiecznyAdresPotwierdzenia,
  bladPunktu,
  bledyNaPola,
  daneZFormularza,
  KOMUNIKAT_KOSZYK_ZAMOWIONY,
  kosztDostawy,
  normalizujKodPocztowy,
  odciskProby,
  zachowajKluczPoBledzie,
  zdanieBledu,
  type PolaZamowienia,
} from '@/lib/sklep/zamowienie'
import { sprawdzDaneZamowienia } from '@/lib/zamowienie/schemat'

const METODY: Dostawa[] = [
  {
    id: 'paczkomat',
    nazwa: 'Paczkomat',
    cenaGrosze: 1499,
    czas: '1–2 dni',
    miejsce: null,
    wymagaPunktu: true,
  },
  {
    id: 'kurier',
    nazwa: 'Kurier',
    cenaGrosze: 1999,
    czas: '1–2 dni',
    miejsce: null,
    wymagaPunktu: false,
  },
]

const SEKRET = 'a'.repeat(40)

const POLA: PolaZamowienia = {
  email: '  klient@example.com ',
  imie: 'Anna',
  nazwisko: 'Kowalska',
  telefon: '600 100 200',
  ulica: 'Długa 1/2',
  kodPocztowy: ' 30-001 ',
  miasto: 'Kraków',
  dostawa: 'paczkomat',
  punktOdbioru: 'KRA01M',
  platnosc: 'przelew',
  uwagi: '',
  zgodaRegulamin: true,
}

describe('daneZFormularza', () => {
  it('układa pola w kształt kontraktu i przycina e-mail oraz kod pocztowy', () => {
    const dane = daneZFormularza(POLA, { id: 7, sekret: SEKRET }, METODY)

    expect(dane).toMatchObject({
      koszyk: { id: 7, sekret: SEKRET },
      email: 'klient@example.com',
      adres: { imie: 'Anna', nazwisko: 'Kowalska', kodPocztowy: '30-001', miasto: 'Kraków' },
      dostawa: { klucz: 'paczkomat', kodPunktu: 'KRA01M' },
      platnosc: { dostawca: 'przelew' },
      zgody: { regulamin: true },
    })
    expect(sprawdzDaneZamowienia(dane).ok).toBe(true)
  })

  it('pomija sekret koszyka, który nie wygląda jak sekret wtyczki', () => {
    const dane = daneZFormularza(POLA, { id: 7, sekret: '<script>' }, METODY)

    expect(dane.koszyk).toEqual({ id: 7 })
  })

  it('nie wysyła kodu punktu przy dostawie, która punktu nie wymaga', () => {
    const pola = { ...POLA, dostawa: 'kurier', punktOdbioru: 'KRA 01' }

    const dane = daneZFormularza(pola, { id: 7 }, METODY)

    expect(dane.dostawa).toEqual({ klucz: 'kurier', kodPunktu: '' })
    expect(sprawdzDaneZamowienia(dane).ok).toBe(true)
  })

  it('zostawia niezaznaczoną zgodę jako błąd walidacji', () => {
    const dane = daneZFormularza({ ...POLA, zgodaRegulamin: false }, { id: 7 }, METODY)

    const wynik = sprawdzDaneZamowienia(dane)

    expect(wynik.ok).toBe(false)
    if (!wynik.ok)
      expect(bledyNaPola(wynik.bledy).pola.map((b) => b.pole)).toEqual(['zgodaRegulamin'])
  })

  it('przyjmuje kod pocztowy wpisany bez myślnika (klawiatura numeryczna telefonu)', () => {
    const dane = daneZFormularza({ ...POLA, kodPocztowy: ' 30001 ' }, { id: 7 }, METODY)

    expect(dane.adres.kodPocztowy).toBe('30-001')
    expect(sprawdzDaneZamowienia(dane).ok).toBe(true)
  })
})

describe('normalizujKodPocztowy', () => {
  it.each([
    ['30001', '30-001'],
    [' 30-001 ', '30-001'],
    ['00000', '00-000'],
  ])('%j → %j', (wpisany, oczekiwany) => {
    expect(normalizujKodPocztowy(wpisany)).toBe(oczekiwany)
  })

  it.each(['3000', '300011', '30 001', 'ab-cde', ''])(
    'nie zgaduje przy innej liczbie cyfr ani znakach: %j',
    (wpisany) => {
      expect(normalizujKodPocztowy(wpisany)).toBe(wpisany.trim())
    },
  )
})

describe('stanKoszyka', () => {
  const KOSZYK = { items: [] }
  const zKoszykiem = { cart: { docs: [5] } }
  const bezKoszyka = { cart: { docs: [] } }

  it('przed zamontowaniem w przeglądarce zawsze wczytuje (serwer nie zna pamięci przeglądarki)', () => {
    expect(
      stanKoszyka({
        zamontowano: false,
        koszyk: KOSZYK,
        zalogowany: false,
        klient: null,
        koszykWPamieci: false,
      }),
    ).toBe('wczytywanie')
  })

  it('koszyk z wtyczki jest gotowy niezależnie od reszty', () => {
    expect(
      stanKoszyka({
        zamontowano: true,
        koszyk: KOSZYK,
        zalogowany: true,
        klient: null,
        koszykWPamieci: true,
      }),
    ).toBe('gotowy')
  })

  it('gość bez koszyka w pamięci przeglądarki od razu go nie ma; z koszykiem w pamięci czeka', () => {
    const gosc = { zamontowano: true, koszyk: undefined, zalogowany: false, klient: null }
    expect(stanKoszyka({ ...gosc, koszykWPamieci: false })).toBe('brak')
    expect(stanKoszyka({ ...gosc, koszykWPamieci: true })).toBe('wczytywanie')
  })

  it('zalogowany czeka na klienta z wtyczki, a potem na koszyk z `user.cart`', () => {
    const klient = { zamontowano: true, koszyk: undefined, zalogowany: true, koszykWPamieci: false }
    expect(stanKoszyka({ ...klient, klient: null })).toBe('wczytywanie')
    expect(stanKoszyka({ ...klient, klient: zKoszykiem })).toBe('wczytywanie')
    expect(stanKoszyka({ ...klient, klient: bezKoszyka })).toBe('brak')
    expect(stanKoszyka({ ...klient, klient: {} })).toBe('brak')
  })

  it('zalogowany z koszykiem gościa w pamięci czeka na jego wczytanie', () => {
    expect(
      stanKoszyka({
        zamontowano: true,
        koszyk: undefined,
        zalogowany: true,
        klient: bezKoszyka,
        koszykWPamieci: true,
      }),
    ).toBe('wczytywanie')
  })
})

describe('bledyNaPola', () => {
  it('przypisuje ścieżki serwera do pól w kolejności pól na stronie', () => {
    const wynik = bledyNaPola({
      'zgody.regulamin': 'Zaakceptuj regulamin.',
      'adres.kodPocztowy': 'Kod pocztowy w formacie 00-000.',
      email: 'Podaj e-mail.',
      'dostawa.kodPunktu': BRAK_PUNKTU,
    })

    expect(wynik.pola.map((b) => b.pole)).toEqual([
      'email',
      'kodPocztowy',
      'punktOdbioru',
      'zgodaRegulamin',
    ])
    expect(wynik.ogolne).toEqual([])
  })

  it('zbiera nieznane ścieżki jako komunikaty ogólne bez powtórzeń', () => {
    const wynik = bledyNaPola({
      koszyk: 'Zły koszyk.',
      'koszyk.id': 'Zły koszyk.',
      inne: 'Coś jeszcze.',
    })

    expect(wynik.pola).toEqual([])
    expect(wynik.ogolne).toEqual(['Zły koszyk.', 'Coś jeszcze.'])
  })

  it('zostawia pierwszy komunikat, gdy dwie ścieżki trafiają w to samo pole', () => {
    const wynik = bledyNaPola({ dostawa: 'Wybierz dostawę.', 'dostawa.klucz': 'Nieznana dostawa.' })

    expect(wynik.pola).toEqual([{ pole: 'dostawa', komunikat: 'Wybierz dostawę.' }])
  })
})

describe('bladPunktu', () => {
  it('wymaga kodu punktu tylko przy dostawie do punktu', () => {
    expect(bladPunktu({ ...POLA, punktOdbioru: '  ' }, METODY)).toEqual({
      'dostawa.kodPunktu': BRAK_PUNKTU,
    })
    expect(bladPunktu({ ...POLA, dostawa: 'kurier', punktOdbioru: '' }, METODY)).toEqual({})
    expect(bladPunktu(POLA, METODY)).toEqual({})
  })
})

describe('kosztDostawy', () => {
  it('zeruje dostawę od progu liczonego od wartości produktów', () => {
    expect(kosztDostawy(19_999, 1499, 20_000)).toBe(1499)
    expect(kosztDostawy(20_000, 1499, 20_000)).toBe(0)
  })

  it('bez progu zawsze liczy cenę metody', () => {
    expect(kosztDostawy(999_999, 1499, null)).toBe(1499)
    expect(kosztDostawy(999_999, 1499, undefined)).toBe(1499)
    expect(kosztDostawy(999_999, 1499, -1)).toBe(1499)
  })
})

describe('klucz idempotencji', () => {
  const dane = daneZFormularza(POLA, { id: 7 }, METODY)
  const pozycja = { id: 'p1', ilosc: 1 } as Parameters<typeof odciskProby>[1][number]

  it('daje ten sam odcisk dla tych samych danych i koszyka', () => {
    expect(odciskProby(dane, [pozycja])).toBe(odciskProby({ ...dane }, [{ ...pozycja }]))
  })

  it('zmienia odcisk po zmianie danych albo liczby sztuk', () => {
    const bazowy = odciskProby(dane, [pozycja])

    expect(odciskProby({ ...dane, email: 'inny@example.com' }, [pozycja])).not.toBe(bazowy)
    expect(odciskProby(dane, [{ ...pozycja, ilosc: 2 }])).not.toBe(bazowy)
  })

  it('zachowuje klucz po zerwanym połączeniu i błędzie serwera, a zmienia po odmowie', () => {
    expect(zachowajKluczPoBledzie(0)).toBe(true)
    expect(zachowajKluczPoBledzie(502)).toBe(true)
    expect(zachowajKluczPoBledzie(409)).toBe(false)
    expect(zachowajKluczPoBledzie(429)).toBe(false)
    expect(zachowajKluczPoBledzie(400)).toBe(false)
  })
})

describe('zdanieBledu', () => {
  it('przy limicie prób mówi, że dane zostają w formularzu', () => {
    expect(zdanieBledu('Zbyt wiele prób.', 429)).toContain('wpisane dane zostają')
  })

  it('przy konflikcie zostawia zdanie serwera i dopisuje, co zrobić', () => {
    const zdanie = zdanieBledu('Ten koszyk został już zamówiony.', 409)

    expect(zdanie.startsWith('Ten koszyk został już zamówiony.')).toBe(true)
    expect(zdanie).toContain('Sprawdź koszyk')
  })

  it('zdanie o potwierdzeniu na e-mail tylko przy koszyku już zamówionym', () => {
    expect(zdanieBledu(KOMUNIKAT_KOSZYK_ZAMOWIONY, 409)).toContain('potwierdzenie przyszło')
    const kolor = zdanieBledu(
      'Kolor „Róż” produktu „Wazon” jest chwilowo niedostępny. Wybierz inny kolor albo usuń tę pozycję z koszyka.',
      409,
    )
    expect(kolor).not.toContain('potwierdzenie')
    expect(kolor.startsWith('Kolor „Róż”')).toBe(true)
  })

  it('inne błędy pokazuje słowami serwera', () => {
    expect(zdanieBledu('Brak połączenia.', 0)).toBe('Brak połączenia.')
  })
})

describe('bezpiecznyAdresPlatnosci', () => {
  const BAZA = 'https://sklep.example'

  it('przepuszcza adresy http(s), także względne', () => {
    expect(bezpiecznyAdresPlatnosci('https://platnosci.example/p/1', BAZA)).toBe(
      'https://platnosci.example/p/1',
    )
    expect(bezpiecznyAdresPlatnosci('/zamowienie/1?token=abc', BAZA)).toBe(
      'https://sklep.example/zamowienie/1?token=abc',
    )
  })

  it('odrzuca schematy, które wykonują kod albo nie są stroną', () => {
    expect(bezpiecznyAdresPlatnosci('javascript:alert(1)', BAZA)).toBeNull()
    expect(bezpiecznyAdresPlatnosci('data:text/html,x', BAZA)).toBeNull()
  })

  it('zwykłe http przepuszcza tylko w obrębie własnej strony', () => {
    const LOKALNIE = 'http://localhost:3210'

    expect(
      bezpiecznyAdresPlatnosci('/api/platnosci/testowy/bramka?platnosc=test_1', LOKALNIE),
    ).toBe('http://localhost:3210/api/platnosci/testowy/bramka?platnosc=test_1')
    expect(bezpiecznyAdresPlatnosci('http://platnosci.example/p/1', LOKALNIE)).toBeNull()
    expect(bezpiecznyAdresPlatnosci('http://platnosci.example/p/1', BAZA)).toBeNull()
  })

  it('odrzuca brak adresu, żeby nie przejść pod „/undefined”', () => {
    expect(bezpiecznyAdresPlatnosci(undefined, BAZA)).toBeNull()
    expect(bezpiecznyAdresPlatnosci('  ', BAZA)).toBeNull()
  })
})

describe('bezpiecznyAdresPotwierdzenia', () => {
  it('przepuszcza tylko ścieżkę strony zamówienia z tokenem', () => {
    expect(bezpiecznyAdresPotwierdzenia('/zamowienie/12?token=abc-DEF_123')).toBe(
      '/zamowienie/12?token=abc-DEF_123',
    )
  })

  it('odrzuca adresy, które wyprowadziłyby klienta poza sklep', () => {
    expect(bezpiecznyAdresPotwierdzenia('https://obcy.example/zamowienie/1?token=a')).toBeNull()
    expect(bezpiecznyAdresPotwierdzenia('//obcy.example/zamowienie/1?token=a')).toBeNull()
    expect(bezpiecznyAdresPotwierdzenia('/zamowienie/1?token=a&next=//obcy.example')).toBeNull()
    expect(bezpiecznyAdresPotwierdzenia('javascript:alert(1)')).toBeNull()
    expect(bezpiecznyAdresPotwierdzenia(undefined)).toBeNull()
  })
})

describe('koszyk już zamówiony', () => {
  it('jest dla witryny pusty', () => {
    const koszyk = { items: [], purchasedAt: '2026-12-13T10:00:00.000Z' }

    expect(koszykZamowiony(koszyk)).toBe(true)
    expect(pozycjeKoszyka(koszyk)).toEqual([])
  })

  it('koszyk bez daty zamówienia i brak koszyka nie są zamówione', () => {
    expect(koszykZamowiony({ items: [], purchasedAt: null })).toBe(false)
    expect(koszykZamowiony(null)).toBe(false)
    expect(koszykZamowiony(undefined)).toBe(false)
  })
})

describe('czyKoszykZamowieniaWrocil', () => {
  const pozycja = {
    id: 'p1',
    product: {
      id: 1,
      slug: 'wazon-spirala',
      title: 'Wazon Spirala',
      priceInPLN: 8900,
      gallery: [],
    },
    variant: null,
    quantity: 1,
  }
  const koszyk = (zmiany: Record<string, unknown> = {}) =>
    ({ id: 7, items: [pozycja], purchasedAt: null, ...zmiany }) as unknown as Parameters<
      typeof czyKoszykZamowieniaWrocil
    >[0]

  it('ten sam, zwolniony koszyk z pozycjami: rzeczy wróciły', () => {
    expect(czyKoszykZamowieniaWrocil(koszyk(), 7)).toBe(true)
    expect(czyKoszykZamowieniaWrocil(koszyk(), '7')).toBe(true)
  })

  it('inny koszyk, nadal zamówiony, pusty albo nieznany: nie obiecujemy powrotu', () => {
    expect(czyKoszykZamowieniaWrocil(koszyk({ id: 8 }), 7)).toBe(false)
    expect(czyKoszykZamowieniaWrocil(koszyk({ purchasedAt: '2026-12-13T10:00:00.000Z' }), 7)).toBe(
      false,
    )
    expect(czyKoszykZamowieniaWrocil(koszyk({ items: [] }), 7)).toBe(false)
    expect(czyKoszykZamowieniaWrocil(undefined, 7)).toBe(false)
    expect(czyKoszykZamowieniaWrocil(koszyk(), null)).toBe(false)
  })
})

describe('akcentStrony', () => {
  it('dla koloru z gotowej piątki zwraca sam klucz', () => {
    expect(akcentStrony('#ff5b24', TUSZ)).toEqual({ klucz: 'pomarancz' })
  })

  it('dla własnego koloru zwraca klucz „wlasny” i dwie zmienne', () => {
    expect(akcentStrony(' #2563eb ', BIEL)).toEqual({
      klucz: AKCENT_WLASNY,
      zmienne: { '--akcent-wlasny': '#2563EB', '--na-akcencie-wlasny': BIEL },
    })
  })

  it('bez podanego koloru tekstu dobiera go z kontrastu', () => {
    expect(akcentStrony('#2563EB', null).zmienne?.['--na-akcencie-wlasny']).toBe(BIEL)
    expect(akcentStrony('#E8590C', 'red').zmienne?.['--na-akcencie-wlasny']).toBe(TUSZ)
  })

  it('własny kolor zlewający się z tłem jasnym albo nocnym (< 3:1) zamienia na akcent domyślny', () => {
    expect(akcentStrony('#FFE680', TUSZ)).toEqual({ klucz: 'pomarancz' })
    expect(akcentStrony('#1A2B3C', BIEL)).toEqual({ klucz: 'pomarancz' })
  })

  it('własny kolor bez czytelnego tekstu (kontrast < 4,5:1 z tuszem i bielą) zamienia na akcent domyślny', () => {
    expect(akcentStrony('#7A7A7A', BIEL)).toEqual({ klucz: 'pomarancz' })
    expect(akcentStrony('#7A7A7A', null)).toEqual({ klucz: 'pomarancz' })
  })

  it('podany kolor tekstu o za słabym kontraście zastępuje lepszym', () => {
    expect(akcentStrony('#E8590C', BIEL).zmienne?.['--na-akcencie-wlasny']).toBe(TUSZ)
  })

  it('złą wartość zamienia na akcent domyślny bez zmiennych', () => {
    expect(akcentStrony('url(x)', BIEL)).toEqual({ klucz: 'pomarancz' })
    expect(akcentStrony(null, null)).toEqual({ klucz: 'pomarancz' })
  })
})

describe('kolorNaPoczatek', () => {
  const KOLORY = [
    { id: 'kreda', dostepny: false },
    { id: 'grafit', dostepny: true },
    { id: 'mieta', dostepny: true },
  ]

  it('bierze kolor z adresu, gdy jest dostępny', () => {
    expect(kolorNaPoczatek(KOLORY, 'mieta')?.id).toBe('mieta')
  })

  it('zamiast koloru „chwilowo brak” bierze pierwszy dostępny', () => {
    expect(kolorNaPoczatek(KOLORY, 'kreda')?.id).toBe('grafit')
    expect(kolorNaPoczatek(KOLORY)?.id).toBe('grafit')
  })

  it('gdy żaden nie jest dostępny, zostaje pierwszy z listy; pusta lista daje null', () => {
    expect(kolorNaPoczatek([{ id: 'kreda', dostepny: false }], 'kreda')?.id).toBe('kreda')
    expect(kolorNaPoczatek([], 'kreda')).toBeNull()
  })
})

describe('dane sprzedawcy', () => {
  const PELNE: Sprzedawca = {
    nazwa: 'Perun Kowalski Druk 3D',
    nip: '1234567890',
    ulica: 'ul. Długa 1',
    kodPocztowy: '30-001',
    miasto: 'Kraków',
  }
  const SAMA_NAZWA: Sprzedawca = {
    nazwa: 'Perun Kowalski',
    nip: null,
    ulica: null,
    kodPocztowy: null,
    miasto: null,
  }

  it('składa adres i pełne dane w jedną linię', () => {
    expect(adresSprzedawcy(PELNE)).toBe('ul. Długa 1, 30-001 Kraków')
    expect(daneSprzedawcy(PELNE)).toBe(
      'Perun Kowalski Druk 3D, ul. Długa 1, 30-001 Kraków, NIP 1234567890',
    )
  })

  it('pomija to, czego sprzedawca nie podał', () => {
    expect(adresSprzedawcy(SAMA_NAZWA)).toBeNull()
    expect(daneSprzedawcy(SAMA_NAZWA)).toBe('Perun Kowalski')
    expect(adresSprzedawcy({ ...SAMA_NAZWA, miasto: 'Kraków' })).toBe('Kraków')
  })

  it('zamienia numer telefonu na adres tel: albo odmawia, gdy to nie numer', () => {
    expect(adresTelefonu('+48 600 100 200')).toBe('tel:+48600100200')
    expect(adresTelefonu('(12) 345-67-89')).toBe('tel:123456789')
    expect(adresTelefonu('zadzwoń')).toBeNull()
    expect(adresTelefonu('12 34')).toBeNull()
  })

  it('zamienia e-mail na adres mailto: tylko wtedy, gdy wpis jest samym adresem', () => {
    expect(adresPoczty(' kontakt@example.com ')).toBe('mailto:kontakt@example.com')
    expect(adresPoczty('a@b.pl?bcc=x@y.pl&body=tekst')).toBeNull()
    expect(adresPoczty('napisz do nas')).toBeNull()
    expect(adresPoczty(null)).toBeNull()
  })
})

describe('ostatnie zamówienie w karcie przeglądarki', () => {
  afterEach(() => vi.unstubAllGlobals())

  function pamiecKarty(): Map<string, string> {
    const pamiec = new Map<string, string>()
    vi.stubGlobal('sessionStorage', {
      getItem: (klucz: string) => pamiec.get(klucz) ?? null,
      setItem: (klucz: string, wartosc: string) => void pamiec.set(klucz, wartosc),
      removeItem: (klucz: string) => void pamiec.delete(klucz),
    })
    return pamiec
  }

  it('zapomina adres, gdy skrót przestaje być potrzebny', () => {
    pamiecKarty()
    zapamietajOstatnieZamowienie('/zamowienie/12?token=abc')

    zapomnijOstatnieZamowienie()

    expect(adresOstatniegoZamowienia()).toBeNull()
  })

  it('zapamiętuje adres strony zamówienia z tokenem', () => {
    pamiecKarty()

    zapamietajOstatnieZamowienie('/zamowienie/12?token=abc-DEF_123')

    expect(adresOstatniegoZamowienia()).toBe('/zamowienie/12?token=abc-DEF_123')
  })

  it('nie zapisuje ani nie zwraca adresu spoza strony zamówienia', () => {
    const pamiec = pamiecKarty()

    zapamietajOstatnieZamowienie('https://obcy.example/zamowienie/1?token=a')
    expect(pamiec.size).toBe(0)

    pamiec.set('ostatnie-zamowienie', 'javascript:alert(1)')
    expect(adresOstatniegoZamowienia()).toBeNull()
  })

  it('przy zablokowanej pamięci przeglądarki nie rzuca', () => {
    vi.stubGlobal('sessionStorage', {
      getItem: () => {
        throw new Error('zablokowane')
      },
      setItem: () => {
        throw new Error('zablokowane')
      },
      removeItem: () => {
        throw new Error('zablokowane')
      },
    })

    expect(() => zapomnijOstatnieZamowienie()).not.toThrow()
    expect(() => zapamietajOstatnieZamowienie('/zamowienie/1?token=a')).not.toThrow()
    expect(adresOstatniegoZamowienia()).toBeNull()
  })
})
