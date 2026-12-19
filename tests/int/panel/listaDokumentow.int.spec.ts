// @vitest-environment node
/**
 * Lista kontrolna o danych sprzedawcy i dokumentach sklepu (src/panel/pulpit/listaKontrolna.ts):
 * puste dane sprzedawcy i niezmienione dane przykładowe z dane/sklep.json to „do zrobienia”;
 * regulamin i polityka to wzór — punkt jest gotowy dopiero z datą „obowiązują od”.
 */
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { UstawieniaSklepu } from '@/payload-types'
import { wczytajDane } from '@/seed/dane'
import { zbudujListeKontrolna } from '@/panel/pulpit/listaKontrolna'
import { administrator, payloadTestowy } from '../../helpers/zamowienia'

let payload: Payload
let adminId: number | string
let przed: UstawieniaSklepu

const zapisz = (data: Record<string, unknown>) =>
  payload.updateGlobal({ slug: 'ustawienia-sklepu', data, overrideAccess: true })

async function punkt(klucz: string) {
  const lista = await zbudujListeKontrolna(payload, adminId)
  return lista.punkty.find((p) => p.klucz === klucz)
}

beforeAll(async () => {
  payload = await payloadTestowy()
  adminId = (await administrator(payload)).id
  przed = (await payload.findGlobal({
    slug: 'ustawienia-sklepu',
    depth: 0,
    overrideAccess: true,
  })) as UstawieniaSklepu
})

afterAll(async () => {
  await zapisz({ email: przed.email, sprzedawca: przed.sprzedawca, zwroty: przed.zwroty })
})

describe('punkt „Dane sprzedawcy”', () => {
  it('puste dane: do zrobienia', async () => {
    await zapisz({ sprzedawca: { nazwa: '', nip: '', ulica: '', kodPocztowy: '', miasto: '' } })
    const p = await punkt('sprzedawca')
    expect(p?.stan).toBe('do-zrobienia')
    expect(p?.opis).toMatch(/nazw/i)
  })

  it('dane przykładowe z szablonu: do zrobienia z informacją, że to przykład', async () => {
    const { sklep } = await wczytajDane()
    await zapisz({ sprzedawca: { ...sklep.sprzedawca, nip: '' } })
    const p = await punkt('sprzedawca')
    expect(p?.stan).toBe('do-zrobienia')
    expect(p?.opis).toMatch(/przykład/i)
  })

  it('własne dane i własny e-mail kontaktowy: gotowe', async () => {
    await zapisz({
      // E-mail z zasiewu (example.com) też jest „do zrobienia” — zob. emailSprzedawcy.int.spec.ts.
      email: 'sprzedawca@pracownia-warstwa.pl',
      sprzedawca: {
        nazwa: 'Pracownia Testowa',
        nip: '',
        ulica: 'ul. Testowa 2',
        kodPocztowy: '11-111',
        miasto: 'Testowo',
      },
    })
    expect((await punkt('sprzedawca'))?.stan).toBe('gotowe')
  })
})

describe('punkt „Regulamin i polityka prywatności”', () => {
  it('bez daty obowiązywania: do zrobienia, opis mówi, że to wzór, nie porada prawna', async () => {
    await zapisz({ zwroty: { ...przed.zwroty, obowiazujeOd: null } })
    const p = await punkt('dokumenty')
    expect(p?.stan).toBe('do-zrobienia')
    expect(p?.tytul).toMatch(/regulamin/i)
    expect(p?.opis).toMatch(/wzór/i)
    expect(p?.opis).toMatch(/porad/i)
  })

  it('z datą obowiązywania: gotowe', async () => {
    await zapisz({ zwroty: { ...przed.zwroty, obowiazujeOd: '2027-01-01T00:00:00.000Z' } })
    expect((await punkt('dokumenty'))?.stan).toBe('gotowe')
  })
})

describe('dane pokazowe w pliku szablonu', () => {
  it('nie zawierają numeru rachunku ani NIP-u', async () => {
    const dane = await wczytajDane()
    const tekst = JSON.stringify(dane)
    expect(dane.sklep.sprzedawca?.nip).toBe('')
    expect(tekst).not.toMatch(/numerRachunku|telefonBlik/)
    expect(tekst).not.toMatch(/\b\d{26}\b/)
  })
})
