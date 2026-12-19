// @vitest-environment node
/**
 * Porządki zapytań o druk z pliku: zamknięte i odrzucone znikają po 30 dniach, bez odpowiedzi
 * (nowe, wycenione) po 90 dniach — razem z plikiem na dysku; błąd tego kroku nie zatrzymuje
 * pozostałych porządków.
 */
import { existsSync } from 'fs'
import type { Payload } from 'payload'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { usunStareZapytaniaODruk } from '@/lib/drukZPliku/porzadki'
import { KATALOG_PLIKOW, sciezkaPliku, zapiszPlik } from '@/lib/drukZPliku/plik'
import type { StanZapytania } from '@/lib/drukZPliku/stale'
import { wykonajPorzadki } from '@/lib/porzadki'
import { payloadTestowy } from '../../helpers/zamowienia'
import { stlBinarny } from './pliki'

const DZIEN = 24 * 60 * 60 * 1000
let payload: Payload

async function zapytanie(stan: StanZapytania) {
  const naDysku = await zapiszPlik(stlBinarny(1), 'stl')
  return payload.create({
    collection: 'zapytania-o-druk',
    data: {
      imie: 'Test porządków',
      email: 'porzadki@test.local',
      kolor: 'PLA — Grafit',
      ilosc: 1,
      stan,
      plik: { nazwa: 'a.stl', rozmiar: 134, rodzaj: 'stl', naDysku },
    },
    overrideAccess: true,
  })
}

const istnieje = async (id: number) =>
  Boolean(
    await payload.findByID({
      collection: 'zapytania-o-druk',
      id,
      overrideAccess: true,
      disableErrors: true,
    }),
  )
const plikIstnieje = (nazwa: string | null | undefined) =>
  Boolean(nazwa && existsSync(sciezkaPliku(nazwa, KATALOG_PLIKOW) ?? ''))

beforeAll(async () => {
  payload = await payloadTestowy()
})

afterEach(() => vi.restoreAllMocks())

afterAll(async () => {
  await payload.delete({
    collection: 'zapytania-o-druk',
    where: { id: { exists: true } },
    overrideAccess: true,
  })
})

describe('usunStareZapytaniaODruk', () => {
  it('po 31 dniach usuwa zamknięte i odrzucone (z plikami), zostawia nowe i wycenione', async () => {
    const [zamkniete, odrzucone, nowe, wycenione] = await Promise.all(
      (['zamkniete', 'odrzucone', 'nowe', 'wycenione'] as const).map(zapytanie),
    )
    await usunStareZapytaniaODruk(payload, Date.now() + 31 * DZIEN)
    expect(await istnieje(zamkniete!.id)).toBe(false)
    expect(await istnieje(odrzucone!.id)).toBe(false)
    expect(plikIstnieje(zamkniete!.plik?.naDysku)).toBe(false)
    expect(plikIstnieje(odrzucone!.plik?.naDysku)).toBe(false)
    expect(await istnieje(nowe!.id)).toBe(true)
    expect(await istnieje(wycenione!.id)).toBe(true)
    expect(plikIstnieje(nowe!.plik?.naDysku)).toBe(true)
  })

  it('przed terminem niczego nie usuwa; po 91 dniach usuwa też zapytania bez odpowiedzi', async () => {
    const zamkniete = await zapytanie('zamkniete')
    const nowe = await zapytanie('nowe')
    expect(await usunStareZapytaniaODruk(payload, Date.now() + 29 * DZIEN)).toBe(0)
    expect(await istnieje(zamkniete.id)).toBe(true)
    await usunStareZapytaniaODruk(payload, Date.now() + 91 * DZIEN)
    expect(await istnieje(nowe.id)).toBe(false)
    expect(plikIstnieje(nowe.plik?.naDysku)).toBe(false)
  })

  it('termin liczy się od zmiany stanu, nie od utworzenia', async () => {
    const nowe = await zapytanie('nowe')
    // Zamknięte „dziś”: termin 30 dni od dziś, choć zapytanie powstało wcześniej.
    await payload.update({
      collection: 'zapytania-o-druk',
      id: nowe.id,
      data: { stan: 'zamkniete' },
      overrideAccess: true,
    })
    expect(await usunStareZapytaniaODruk(payload, Date.now() + 29 * DZIEN)).toBe(0)
    expect(await usunStareZapytaniaODruk(payload, Date.now() + 31 * DZIEN)).toBe(1)
  })
})

describe('krok w wykonajPorzadki', () => {
  it('liczy usunięte zapytania w wyniku porządków', async () => {
    await zapytanie('odrzucone')
    const wynik = await wykonajPorzadki(payload, Date.now() + 31 * DZIEN)
    expect(wynik.zapytaniaODruk).toBe(1)
  })

  it('błąd kroku zapytań trafia do logu i nie zatrzymuje pozostałych kroków', async () => {
    const usun = payload.delete.bind(payload)
    vi.spyOn(payload, 'delete').mockImplementation(((
      argumenty: Parameters<Payload['delete']>[0],
    ) =>
      argumenty.collection === 'zapytania-o-druk'
        ? Promise.reject(new Error('awaria dysku'))
        : usun(argumenty)) as Payload['delete'])
    const blad = vi.spyOn(payload.logger, 'error').mockImplementation(() => undefined)
    const wynik = await wykonajPorzadki(payload, Date.now())
    expect(wynik.zapytaniaODruk).toBe(0)
    expect(typeof wynik.koszyki).toBe('number')
    expect(typeof wynik.przelewy).toBe('number')
    expect(JSON.stringify(blad.mock.calls)).toContain('zapytania o druk')
  })
})
