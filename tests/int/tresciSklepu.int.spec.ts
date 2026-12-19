// @vitest-environment node
/**
 * Treści sklepu z panelu (zakładka „Treści sklepu” w Ustawieniach, src/lib/sklep/tresci.ts):
 * puste pola dają dzisiejsze teksty, przełącznik druku z pliku chowa odnośniki i zdania,
 * „Wysyłam do” zmienia zdanie w regulaminie, teksty z panelu są czystym tekstem.
 */
import { describe, expect, it } from 'vitest'

import { zdanieOOdstapieniu } from '@/lib/sklep/dokumenty'
import {
  DOMYSLNE_HASLO,
  DOMYSLNY_WSTEP_JAK_TO_DZIALA,
  MAKS_DRUK_DZIENNIE,
  akapity,
  hasloStrony,
  odnosnikiNaglowka,
  podtytulStrony,
  tresciZUstawien,
  walidujDrukDziennie,
  walidujKrotkiTekst,
  walidujTekstBezHtml,
  walidujZakresDni,
  wstepJakToDziala,
  zdanieOObszarzeWysylki,
} from '@/lib/sklep/tresci'
import type { ZasadyZwrotow } from '@/lib/sklep/typy'

const ZWROTY: ZasadyZwrotow = {
  dniNaOdstapienie: 14,
  kosztOdeslania: 'klient',
  adres: null,
  obowiazujeOd: null,
}
const CZAS = { odDni: 3, doDni: 5 }

describe('tresciZUstawien', () => {
  it('brak zakładki (stara baza) = dzisiejsze zachowanie sklepu', () => {
    expect(tresciZUstawien(undefined)).toEqual({
      drukZPliku: true,
      wysylkaDo: 'polska',
      haslo: null,
      podtytul: null,
      wstepJakToDziala: null,
      oPracowni: [],
      drukDziennie: null,
    })
  })

  it('przycina teksty, puste pole = null', () => {
    const tresci = tresciZUstawien({
      haslo: '  Lampy z drukarki  ',
      podtytul: '   ',
      oPracowni: 'Pierwszy akapit.\n\n\nDrugi akapit.',
    })
    expect(tresci.haslo).toBe('Lampy z drukarki')
    expect(tresci.podtytul).toBeNull()
    expect(tresci.oPracowni).toEqual(['Pierwszy akapit.', 'Drugi akapit.'])
  })

  it('wyłączony druk z pliku, wysyłka do UE', () => {
    const tresci = tresciZUstawien({ drukZPliku: false, wysylkaDo: 'polska-ue' })
    expect(tresci.drukZPliku).toBe(false)
    expect(tresci.wysylkaDo).toBe('polska-ue')
  })

  it('nieznany obszar wysyłki = tylko Polska', () => {
    expect(tresciZUstawien({ wysylkaDo: 'swiat' }).wysylkaDo).toBe('polska')
  })

  it('„Ile rzeczy dziennie”: tylko dodatnia liczba całkowita, inaczej funkcja wyłączona', () => {
    expect(tresciZUstawien({ drukDziennie: 6 }).drukDziennie).toBe(6)
    for (const zla of [0, -2, 2.5, null, Number.NaN]) {
      expect(tresciZUstawien({ drukDziennie: zla }).drukDziennie, String(zla)).toBeNull()
    }
  })
})

describe('teksty strony głównej', () => {
  const bezTresci = tresciZUstawien(undefined)

  it('hasło: własne z panelu, potem opis sklepu, potem dzisiejszy tekst', () => {
    expect(hasloStrony({ opis: null, tresci: { ...bezTresci, haslo: 'Własne hasło' } })).toBe(
      'Własne hasło',
    )
    expect(hasloStrony({ opis: 'Opis sklepu', tresci: bezTresci })).toBe('Opis sklepu')
    expect(hasloStrony({ opis: null, tresci: bezTresci })).toBe(DOMYSLNE_HASLO)
    expect(DOMYSLNE_HASLO).toBe(
      'Rzeczy na biurko i do domu, drukowane na zamówienie w wybranym kolorze.',
    )
  })

  it('podtytuł: własny albo dzisiejsze zdanie z Czasem realizacji', () => {
    expect(podtytulStrony({ czasRealizacji: CZAS, tresci: bezTresci })).toBe(
      'Każdą rzecz drukujemy po złożeniu zamówienia. Zwykle wysyłamy w 3–5 dni roboczych.',
    )
    expect(podtytulStrony({ czasRealizacji: { odDni: 2, doDni: 4 }, tresci: bezTresci })).toContain(
      '2–4 dni roboczych',
    )
    expect(
      podtytulStrony({ czasRealizacji: CZAS, tresci: { ...bezTresci, podtytul: 'Mój podtytuł' } }),
    ).toBe('Mój podtytuł')
  })

  it('wstęp „Jak to działa”: własny albo dzisiejszy', () => {
    expect(wstepJakToDziala(bezTresci)).toBe(DOMYSLNY_WSTEP_JAK_TO_DZIALA)
    expect(wstepJakToDziala({ ...bezTresci, wstepJakToDziala: 'Inaczej.' })).toBe('Inaczej.')
  })
})

describe('druk z pliku klienta', () => {
  it('wyłączony chowa pozycję menu', () => {
    const adresy = (druk: boolean) => odnosnikiNaglowka(druk).map((o) => o.adres)
    expect(adresy(true)).toContain('/#wlasny-plik')
    expect(adresy(false)).not.toContain('/#wlasny-plik')
    expect(adresy(false)).toEqual(['/sklep', '/#jak-to-dziala', '/#pytania'])
  })

  it('zdanie o zwrotach na karcie produktu pomija wydruki z pliku, gdy ich nie ma', () => {
    expect(zdanieOOdstapieniu(ZWROTY)).toContain('Nie dotyczy to wydruków z Twojego pliku.')
    expect(zdanieOOdstapieniu(ZWROTY, false)).not.toContain('pliku')
    expect(zdanieOOdstapieniu(ZWROTY, false)).toContain('14 dni')
  })
})

describe('zdanieOObszarzeWysylki (regulamin)', () => {
  it('tylko Polska — dzisiejsze zdanie', () => {
    expect(zdanieOObszarzeWysylki('polska')).toBe('Sklep wysyła zamówienia na terenie Polski.')
  })

  it('Polska i UE — wysyłka za granicę po ustaleniu w wiadomości', () => {
    const zdanie = zdanieOObszarzeWysylki('polska-ue')
    expect(zdanie).toContain('Polski')
    expect(zdanie).toContain('Unii Europejskiej')
    expect(zdanie).not.toMatch(/\[|\]/)
  })
})

describe('walidacje pól', () => {
  it('tekst bez znaczników HTML', () => {
    expect(walidujTekstBezHtml('Zwykły tekst, 3 < 5 i <3')).toBe(true)
    expect(walidujTekstBezHtml(null)).toBe(true)
    expect(walidujTekstBezHtml('<b>pogrubione</b>')).toMatch(/HTML/)
    expect(walidujTekstBezHtml('a <script>alert(1)</script>')).toMatch(/HTML/)
  })

  it('krótki tekst: limit długości i bez HTML (własny validate zastępuje maxLength Payload)', () => {
    const waliduj = walidujKrotkiTekst(10)
    expect(waliduj('dziesięć z')).toBe(true)
    expect(waliduj('jedenaście z')).toMatch(/najwyżej 10 znaków/)
    expect(waliduj('<i>x</i>')).toMatch(/HTML/)
    expect(waliduj(undefined)).toBe(true)
  })

  it('rzeczy dziennie: puste albo liczba całkowita 1…maks', () => {
    expect(walidujDrukDziennie(null)).toBe(true)
    expect(walidujDrukDziennie(undefined)).toBe(true)
    expect(walidujDrukDziennie(8)).toBe(true)
    expect(walidujDrukDziennie(0)).toMatch(/liczbę/)
    expect(walidujDrukDziennie(1.5)).toMatch(/liczbę/)
    expect(walidujDrukDziennie(MAKS_DRUK_DZIENNIE + 1)).toMatch(/liczbę/)
  })

  it('Czas realizacji: „Do” nie mniejsze niż „Od”', () => {
    expect(walidujZakresDni(3, 5)).toBe(true)
    expect(walidujZakresDni(3, 3)).toBe(true)
    expect(walidujZakresDni(5, 3)).toMatch(/nie może być mniejsze/)
    expect(walidujZakresDni(3, 2.5)).toMatch(/liczbę całkowitą/)
    expect(walidujZakresDni(null, 4)).toBe(true)
  })

  it('akapity dzielone pustą linią', () => {
    expect(akapity('a\nb\n\n  c  ')).toEqual(['a\nb', 'c'])
    expect(akapity('')).toEqual([])
  })
})
