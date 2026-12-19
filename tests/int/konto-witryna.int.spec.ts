// @vitest-environment node
/**
 * Czyste funkcje stron konta klienta (src/components/sklep/konto): polityka haseł w przeglądarce,
 * odczyt błędów REST API Payload, etykiety zamówień. Bez bazy i bez serwera.
 */
import { describe, expect, it } from 'vitest'

import { bladHasla, MAKS_DLUGOSC_HASLA as MAKS_SERWERA, MIN_DLUGOSC_HASLA as MIN_SERWERA } from '@/lib/bezpieczenstwo/hasla'
import { KOMUNIKAT_REJESTRACJI } from '@/collections/Users/hooks/hasloIKonto'
import {
  bladHaslaWPrzegladarce,
  MAKS_DLUGOSC_HASLA,
  MIN_DLUGOSC_HASLA,
  WYMAGANIA_HASLA,
} from '@/components/sklep/konto/hasla'
import { innyEmail } from '@/components/sklep/konto/Komunikat'
import {
  BRAK_POLACZENIA,
  bledyZTresci,
  komunikatOgolny,
  odczytajBledy,
  zdanieLimitu,
  zdanieLogowania,
} from '@/components/sklep/konto/odpowiedz'
import { formatujDate, nazwaStanu, sztukWZamowieniu, tytulZamowienia } from '@/components/sklep/konto/formaty'
import { ETYKIETY_STATUSU, STATUSY_ZAMOWIENIA } from '@/lib/zamowienie/statusy'

const EMAIL = 'Anna.Kowalska@example.com'

describe('polityka haseł w przeglądarce', () => {
  it('ma te same granice długości co serwer', () => {
    expect(MIN_DLUGOSC_HASLA).toBe(MIN_SERWERA)
    expect(MAKS_DLUGOSC_HASLA).toBe(MAKS_SERWERA)
    expect(WYMAGANIA_HASLA).toContain(String(MIN_SERWERA))
  })

  it.each([
    ['krótkie', 'abc123xyz', EMAIL],
    ['za długie', 'a'.repeat(MAKS_SERWERA + 1), EMAIL],
    ['równe adresowi e-mail', EMAIL, EMAIL],
    ['równe adresowi bez wielkości liter i ze spacjami', `  ${EMAIL.toUpperCase()} `, EMAIL],
    ['równe części przed „@”', 'anna.kowalska', EMAIL],
  ])('odrzuca hasło %s tym samym komunikatem co serwer', (_opis, haslo, email) => {
    const wPrzegladarce = bladHaslaWPrzegladarce(haslo, email)
    expect(wPrzegladarce).not.toBeNull()
    expect(wPrzegladarce).toBe(bladHasla(haslo, email))
  })

  it('liczy znaki, a nie jednostki UTF-16 (znak spoza BMP to jeden znak)', () => {
    const dziewiecZnakow = 'ąęść𝔸𝔸𝔸𝔸𝔸'.slice(0, 4 + 5 * 2)
    expect([...dziewiecZnakow]).toHaveLength(9)
    expect(bladHaslaWPrzegladarce(dziewiecZnakow)).toBe(bladHasla(dziewiecZnakow))
    expect(bladHaslaWPrzegladarce(dziewiecZnakow)).not.toBeNull()
  })

  it('przepuszcza popularne hasło — tę listę sprawdza tylko serwer', () => {
    expect(bladHaslaWPrzegladarce('qwerty1234', EMAIL)).toBeNull()
    expect(bladHasla('qwerty1234', EMAIL)).not.toBeNull()
  })

  it('przepuszcza dobre hasło, także bez znanego adresu e-mail (strona resetu)', () => {
    expect(bladHaslaWPrzegladarce('kilka przypadkowych slow', EMAIL)).toBeNull()
    expect(bladHaslaWPrzegladarce('anna.kowalska')).toBeNull()
  })
})

describe('odczyt błędów REST API Payload', () => {
  const bladPol = (pola: { path: string; message: string }[]) => ({
    errors: [{ name: 'ValidationError', message: 'Pole jest nieprawidłowe', data: { errors: pola } }],
  })

  it('rozdziela błędy na pola i pomija ogólny komunikat walidacji', () => {
    const wynik = bledyZTresci(
      bladPol([
        { path: 'obecneHaslo', message: 'Obecne hasło jest nieprawidłowe.' },
        { path: 'password', message: 'Hasło musi mieć co najmniej 10 znaków.' },
        { path: 'password', message: 'drugi komunikat tego samego pola' },
      ]),
    )
    expect(wynik.pola).toEqual({
      obecneHaslo: 'Obecne hasło jest nieprawidłowe.',
      password: 'Hasło musi mieć co najmniej 10 znaków.',
    })
    expect(wynik.komunikat).toBeNull()
  })

  it('przy zajętym adresie przekazuje ogólny komunikat serwera, który nie zdradza istnienia konta', () => {
    const wynik = bledyZTresci(bladPol([{ path: 'email', message: KOMUNIKAT_REJESTRACJI }]))
    expect(wynik.pola.email).toBe(KOMUNIKAT_REJESTRACJI)
    expect(wynik.pola.email).not.toMatch(/już istnieje/i)
  })

  it('czyta limit prób z czasem oczekiwania', () => {
    const wynik = bledyZTresci(
      { errors: [{ message: 'Zbyt wiele prób.', data: { ponowZaS: 125 } }] },
      429,
    )
    expect(wynik).toMatchObject({ status: 429, pola: {}, komunikat: 'Zbyt wiele prób.', ponowZaS: 125 })
    expect(komunikatOgolny(wynik, ['password'], 'zapasowy')).toBe('Zbyt wiele prób. Spróbuj ponownie za 3 min.')
  })

  it.each([null, 'tekst', { errors: 'nie tablica' }, { errors: [null, 5] }])(
    'nie wywraca się na nieznanym kształcie odpowiedzi: %j',
    (tresc) => {
      expect(bledyZTresci(tresc)).toEqual({ status: 400, pola: {}, komunikat: null, ponowZaS: null })
    },
  )

  it('brak połączenia (fetch odrzucony) daje status 0 i komunikat o połączeniu', async () => {
    const wynik = await odczytajBledy(null)
    expect(wynik.status).toBe(0)
    expect(komunikatOgolny(wynik, [], 'zapasowy')).toBe(BRAK_POLACZENIA)
  })

  it('czyta odpowiedź HTTP bez JSON', async () => {
    const wynik = await odczytajBledy(new Response('<html>502</html>', { status: 502 }))
    expect(wynik).toEqual({ status: 502, pola: {}, komunikat: null, ponowZaS: null })
    expect(komunikatOgolny(wynik, ['email'], 'zapasowy')).toBe('zapasowy')
  })

  it('komunikat ogólny tylko wtedy, gdy formularz nie pokaże błędu przy polu', () => {
    const tylkoZnane = bledyZTresci(bladPol([{ path: 'password', message: 'x' }]))
    const nieznane = bledyZTresci(bladPol([{ path: 'roles', message: 'x' }]))
    expect(komunikatOgolny(tylkoZnane, ['password', 'obecneHaslo'], 'zapasowy')).toBeNull()
    expect(komunikatOgolny(nieznane, ['password', 'obecneHaslo'], 'zapasowy')).toBe('zapasowy')
  })

  it.each([
    [null, 'Zbyt wiele prób. Odczekaj chwilę i spróbuj ponownie.'],
    [0, 'Zbyt wiele prób. Odczekaj chwilę i spróbuj ponownie.'],
    [30, 'Zbyt wiele prób. Spróbuj ponownie za minutę.'],
    [900, 'Zbyt wiele prób. Spróbuj ponownie za 15 min.'],
  ])('zdanie limitu dla %s s', (sekundy, zdanie) => {
    expect(zdanieLimitu(sekundy)).toBe(zdanie)
  })
})

describe('zdanie po nieudanym logowaniu', () => {
  const bledy = (status: number, ponowZaS: number | null = null) => ({
    status,
    pola: {},
    komunikat: null,
    ponowZaS,
  })

  it('przy limicie prób mówi o limicie, a nie o złym haśle', () => {
    expect(zdanieLogowania(bledy(429, 600))).toBe('Zbyt wiele prób. Spróbuj ponownie za 10 min.')
  })

  it('bez połączenia mówi o połączeniu', () => {
    expect(zdanieLogowania(bledy(0))).toBe(BRAK_POLACZENIA)
  })

  it('przy awarii serwera nie każe sprawdzać hasła', () => {
    expect(zdanieLogowania(bledy(502))).not.toMatch(/hasło/)
  })

  it('przy odmowie (401) prosi o sprawdzenie e-maila i hasła', () => {
    expect(zdanieLogowania(bledy(401))).toBe('Nie udało się zalogować. Sprawdź e-mail i hasło.')
  })
})

describe('zmiana e-maila wymaga hasła tylko przy innym adresie', () => {
  it('porównuje jak serwer: bez spacji na brzegach i wielkości liter', () => {
    expect(innyEmail(' ANNA.kowalska@example.com ', EMAIL)).toBe(false)
    expect(innyEmail('anna@example.com', EMAIL)).toBe(true)
  })
})

describe('zamówienia w koncie', () => {
  it('pokazuje numer sklepu, a nie identyfikator bazy', () => {
    expect(tytulZamowienia({ numer: 'W-2026-0007' })).toBe('Zamówienie W-2026-0007')
    expect(tytulZamowienia({ numer: '  ' })).toBe('Zamówienie bez numeru')
    expect(tytulZamowienia({ numer: null })).not.toMatch(/\d/)
  })

  it('bierze etykiety stanów z ETYKIETY_STATUSU, a nieznany stan pomija', () => {
    for (const stan of STATUSY_ZAMOWIENIA) expect(nazwaStanu(stan)).toBe(ETYKIETY_STATUSU[stan])
    expect(nazwaStanu('processing')).toBeNull()
    expect(nazwaStanu(undefined)).toBeNull()
  })

  it('liczy sztuki i formatuje datę w strefie sklepu', () => {
    expect(sztukWZamowieniu({ items: [{ quantity: 2 }, { quantity: 3 }] })).toBe(5)
    expect(sztukWZamowieniu({ items: null })).toBe(0)
    expect(formatujDate('2026-12-12T23:30:00.000Z')).toBe('13 grudnia 2026')
    expect(formatujDate('nie data')).toBe('')
    expect(formatujDate(null)).toBe('')
  })
})
