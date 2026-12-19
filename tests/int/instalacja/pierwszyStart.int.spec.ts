// Czyste części kreatora `pnpm pierwszy-start` (narzedzia/lib/pierwszy-start.mjs).
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  KROKI,
  bladDanychAdministratora,
  czyTak,
  krokiDoZrobienia,
  ocenWersjeNode,
  odczytajStan,
  podsumowanie,
  problemyIstniejacegoEnv,
  trescNowegoEnv,
  wczytajEnv,
  wersjaWZakresie,
} from '../../../narzedzia/lib/pierwszy-start.mjs'
import { sprawdzSekret } from '../../../src/lib/bezpieczenstwo/srodowisko.mjs'

const WZOR = readFileSync(path.resolve(__dirname, '../../../.env.example'), 'utf8')
const ZAKRES = '^22.23.5 || ^24.22.3 || >=26.13.1'
const SEKRET = 'a'.repeat(64)
const SEKRET_TESTOWY = 'b'.repeat(64)

describe('wersja Node', () => {
  it('rozpoznaje wersje w zakresie i poza nim', () => {
    expect(wersjaWZakresie('v22.24.0', ZAKRES)).toBe(true)
    expect(wersjaWZakresie('v24.22.3', ZAKRES)).toBe(true)
    expect(wersjaWZakresie('v26.13.1', ZAKRES)).toBe(true)
    expect(wersjaWZakresie('v22.18.0', ZAKRES)).toBe(false)
    expect(wersjaWZakresie('v23.11.0', ZAKRES)).toBe(false)
    expect(wersjaWZakresie('v25.1.0', ZAKRES)).toBe(false)
  })

  it('Node starszy niż 22 zatrzymuje kreator, starszy 22 tylko ostrzega', () => {
    expect(ocenWersjeNode('v20.11.1', ZAKRES).poziom).toBe('blad')
    expect(ocenWersjeNode('v22.18.0', ZAKRES).poziom).toBe('ostrzezenie')
    expect(ocenWersjeNode('v24.22.3', ZAKRES).poziom).toBe('dobrze')
  })
})

describe('nowy plik .env', () => {
  it('wpisuje sekrety we wzór i nie zmienia reszty pliku', () => {
    const tresc = trescNowegoEnv(WZOR, {
      sekrety: { PAYLOAD_SECRET: SEKRET, PLATNOSCI_TESTOWE_SEKRET: SEKRET_TESTOWY },
    })
    const env = wczytajEnv(tresc)
    expect(env.PAYLOAD_SECRET).toBe(SEKRET)
    expect(env.PLATNOSCI_TESTOWE_SEKRET).toBe(SEKRET_TESTOWY)
    expect(env.PLATNOSCI_TESTOWE).toBe('')
    expect(env.NEXT_PUBLIC_SERVER_URL).toBe('http://localhost:3210')
    expect(sprawdzSekret(env, 'PAYLOAD_SECRET', true).poziom).toBe('dobrze')
    // Poza dwoma wierszami z sekretami plik jest identyczny ze wzorem.
    const rozne = tresc.split('\n').filter((w, i) => w !== WZOR.split('\n')[i])
    expect(rozne).toHaveLength(2)
  })

  it('nie zapisuje hasła administratora', () => {
    const env = wczytajEnv(trescNowegoEnv(WZOR, { sekrety: { PAYLOAD_SECRET: SEKRET } }))
    expect(env.SEED_ADMIN_PASSWORD).toBe('')
    expect(env.ADMIN_HASLO).toBe('')
    expect(env.SEED_ADMIN_EMAIL).toBe('')
  })

  it('ustawia inny adres sklepu, gdy go podano', () => {
    const env = wczytajEnv(
      trescNowegoEnv(WZOR, {
        sekrety: { PAYLOAD_SECRET: SEKRET },
        adres: 'http://localhost:3214/',
      }),
    )
    expect(env.NEXT_PUBLIC_SERVER_URL).toBe('http://localhost:3214')
  })

  it('nie nadpisuje sekretu, który we wzorze już jest', () => {
    expect(() =>
      trescNowegoEnv('PAYLOAD_SECRET=juz-jest\n', { sekrety: { PAYLOAD_SECRET: SEKRET } }),
    ).toThrow(/PAYLOAD_SECRET/)
  })
})

describe('odczyt i sprawdzenie istniejącego .env', () => {
  it('czyta wartości z cudzysłowami i pomija komentarze', () => {
    expect(wczytajEnv('# PAYLOAD_SECRET=x\nA="1 2"\nB=\'3\'\r\nC=\n')).toEqual({
      A: '1 2',
      B: '3',
      C: '',
    })
  })

  it('zgłasza pusty i za krótki sekret', () => {
    expect(problemyIstniejacegoEnv({ PAYLOAD_SECRET: '' })[0]).toMatch(/pusty/)
    expect(problemyIstniejacegoEnv({ PAYLOAD_SECRET: 'krotki' })[0]).toMatch(/za krótki/)
    expect(problemyIstniejacegoEnv({ PAYLOAD_SECRET: SEKRET })).toEqual([])
  })
})

describe('dane administratora', () => {
  it('przepuszcza poprawne dane', () => {
    expect(bladDanychAdministratora('perun@sklep.pl', 'dlugie-haslo-2026')).toBeNull()
  })

  it.each([
    ['perun', 'dlugie-haslo-2026', /e-mail/],
    ['perun@sklep.pl', 'krotkie', /12 znaków/],
    ['perun@sklep.pl', ' dlugie-haslo-2026', /spacją/],
    ['perun.kowalski@sklep.pl', 'perun.kowalski', /adres e-mail/],
    ['perun.kowalski@sklep.pl', 'PERUN.KOWALSKI@SKLEP.PL', /adres e-mail/],
  ])('odrzuca %s / %s', (email, haslo, komunikat) => {
    expect(bladDanychAdministratora(email, haslo)).toMatch(komunikat)
  })
})

describe('kroki do zrobienia', () => {
  it('na czystym katalogu robi wszystko', () => {
    expect(krokiDoZrobienia({ saBiblioteki: false, jestEnv: false })).toEqual([...KROKI])
  })

  it('przy powtórce zostaje tylko sprawdzenie bazy', () => {
    expect(
      krokiDoZrobienia({
        saBiblioteki: true,
        jestEnv: true,
        stanBazy: { administratorzy: 1, produkty: 8 },
      }),
    ).toEqual(['baza'])
  })

  it('pyta o dane pokazowe, gdy jest administrator, a nie ma produktów', () => {
    expect(
      krokiDoZrobienia({
        saBiblioteki: true,
        jestEnv: true,
        stanBazy: { administratorzy: 1, produkty: 0 },
      }),
    ).toEqual(['baza', 'dane-pokazowe'])
  })
})

describe('pozostałe', () => {
  it('odczytuje stan bazy z wyjścia polecenia', () => {
    const wyjscie = 'coś\nSTAN_INSTALACJI {"administratorzy":1,"produkty":8}\n'
    expect(odczytajStan(wyjscie)).toEqual({ administratorzy: 1, produkty: 8 })
    expect(odczytajStan('STAN_INSTALACJI {"administratorzy":-1,"produkty":8}')).toBeNull()
    expect(odczytajStan('nic')).toBeNull()
  })

  it('odpowiedź tak/nie z wartością domyślną', () => {
    expect(czyTak('', true)).toBe(true)
    expect(czyTak('n', true)).toBe(false)
    expect(czyTak('T', false)).toBe(true)
  })

  it('podsumowanie podaje port z adresu sklepu', () => {
    expect(podsumowanie({ adres: 'http://localhost:3210' })).toContain('corepack pnpm dev\n')
    expect(podsumowanie({ adres: 'http://localhost:3214' })).toContain('corepack pnpm dev -p 3214')
    expect(podsumowanie({ adres: 'http://localhost:3214' })).toContain(
      'http://localhost:3214/admin',
    )
  })
})
