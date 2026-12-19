// @vitest-environment node
/**
 * Przegląd bezpieczeństwa: obrona serwera pól kwoty (`odrzucKwotyTekstem`) działa
 * w KAŻDEJ kolekcji i globalu z polem `walidujGrosze`, nie tylko w produktach i wariantach.
 * Bez niej tekst „1 234,50” wysłany przez API do kosztu dostawy albo kwoty w Ustawieniach Payload
 * zamieniał przez `parseFloat` na 1 grosz — bez śladu błędu.
 */
import { randomUUID } from 'crypto'
import type { Field, Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import config from '@/payload.config'
import { walidujGrosze } from '@/panel/kwota/kwota'
import { odrzucKwotyTekstem, odrzucKwotyTekstemWGlobalu } from '@/panel/kwota/serwer'
import { wyczyscLimity } from '@/lib/bezpieczenstwo/limitProb'
import { rest, zalogujRest } from '../../helpers/rest'
import { payloadTestowy } from '../../helpers/zamowienia'

/** Czy w polach (także w grupach, wierszach, zakładkach i tablicach) jest pole kwoty. */
function maPoleKwoty(pola: readonly Field[]): boolean {
  return pola.some((pole) => {
    if (pole.type === 'tabs') return pole.tabs.some((z) => maPoleKwoty(z.fields))
    if ('fields' in pole && Array.isArray(pole.fields)) return maPoleKwoty(pole.fields)
    return pole.type === 'number' && 'validate' in pole && pole.validate === walidujGrosze
  })
}

describe('konfiguracja', () => {
  it('każda kolekcja i global z polem kwoty ma hook odrzucający kwoty tekstem (dokładnie raz)', async () => {
    const gotowa = await config
    const kolekcje = gotowa.collections.filter((k) => maPoleKwoty(k.fields))
    expect(kolekcje.map((k) => k.slug)).toEqual(
      expect.arrayContaining([
        'products',
        'variants',
        'variantOptions',
        'dostawy',
        'kody-rabatowe',
        'zapytania-o-druk',
      ]),
    )
    for (const k of kolekcje) {
      const hooki = k.hooks?.beforeOperation ?? []
      expect(
        hooki.filter((h) => h === odrzucKwotyTekstem),
        k.slug,
      ).toHaveLength(1)
    }
    const globale = gotowa.globals.filter((g) => maPoleKwoty(g.fields))
    expect(globale.map((g) => g.slug)).toContain('ustawienia-sklepu')
    for (const g of globale) {
      const hooki = g.hooks?.beforeOperation ?? []
      expect(
        hooki.filter((h) => h === odrzucKwotyTekstemWGlobalu),
        g.slug,
      ).toHaveLength(1)
    }
  })
})

describe('zapis przez API', () => {
  let payload: Payload
  let tokenAdmina: string
  let idDostawy: number
  let poprzednieUstawienia: { darmowa: number | null | undefined; limit: number | null | undefined }
  const CENA = 1699

  beforeAll(async () => {
    payload = await payloadTestowy()
    wyczyscLimity()
    const haslo = `Haslo-${randomUUID()}`
    const admin = await payload.create({
      collection: 'users',
      data: {
        email: `admin-kwoty-${randomUUID().slice(0, 8)}@test.local`,
        password: haslo,
        roles: ['admin'],
      },
      overrideAccess: true,
    })
    tokenAdmina = await zalogujRest(admin.email, haslo, '10.8.1.1')
    const dostawa = await payload.create({
      collection: 'dostawy',
      data: {
        klucz: `test-kwoty-${randomUUID().slice(0, 8)}`,
        nazwa: 'Test kwot',
        cenaGrosze: CENA,
        czas: '1 dzień',
      } as never,
      overrideAccess: true,
    })
    idDostawy = dostawa.id
    const ustawienia = await payload.findGlobal({ slug: 'ustawienia-sklepu', depth: 0 })
    poprzednieUstawienia = {
      darmowa: ustawienia.darmowaDostawaOdGroszy,
      limit: ustawienia.bezFirmy?.limitKwartalnyGroszy,
    }
  })

  afterAll(async () => {
    if (idDostawy)
      await payload.delete({ collection: 'dostawy', id: idDostawy, overrideAccess: true })
    await payload.updateGlobal({
      slug: 'ustawienia-sklepu',
      data: {
        darmowaDostawaOdGroszy: poprzednieUstawienia.darmowa ?? null,
        bezFirmy: { limitKwartalnyGroszy: poprzednieUstawienia.limit ?? null },
      },
    })
  })

  const cenaDostawy = async () =>
    (await payload.findByID({ collection: 'dostawy', id: idDostawy, overrideAccess: true }))
      .cenaGrosze

  it('koszt dostawy „1 234,50” przez REST — 400, cena bez zmian; liczba całkowita przechodzi', async () => {
    const zle = await rest('PATCH', `/dostawy/${idDostawy}`, {
      token: tokenAdmina,
      body: { cenaGrosze: '1 234,50' },
    })
    expect(zle.status).toBe(400)
    expect(await cenaDostawy()).toBe(CENA)

    const dobre = await rest('PATCH', `/dostawy/${idDostawy}`, {
      token: tokenAdmina,
      body: { cenaGrosze: 123450 },
    })
    expect(dobre.status).toBe(200)
    expect(await cenaDostawy()).toBe(123450)
  })

  /** Błąd walidacji dokładnie tego pola z komunikatem o kwocie tekstem (z hooka, przed resztą pól). */
  const bladKwotyTekstem = (sciezka: string) => ({
    data: {
      errors: [{ path: sciezka, message: expect.stringMatching(/tekstem/) }],
    },
  })

  it('kod rabatowy i zapytanie o druk: kwota tekstem odrzucona (Local API)', async () => {
    await expect(
      payload.create({
        collection: 'kody-rabatowe',
        data: { minimalnaWartoscGrosze: '80,00' } as never,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject(bladKwotyTekstem('minimalnaWartoscGrosze'))
    await expect(
      payload.create({
        collection: 'zapytania-o-druk',
        data: { cenaGrosze: '89,00' } as never,
        overrideAccess: true,
      }),
    ).rejects.toMatchObject(bladKwotyTekstem('cenaGrosze'))
  })

  it('Ustawienia: kwota „1 234,50” przez REST — 400, bez zmian; liczba całkowita przechodzi', async () => {
    const przed = await payload.findGlobal({ slug: 'ustawienia-sklepu', depth: 0 })
    const zle = await rest('POST', '/globals/ustawienia-sklepu', {
      token: tokenAdmina,
      body: { darmowaDostawaOdGroszy: '1 234,50' },
    })
    expect(zle.status).toBe(400)
    const zleWGrupie = await rest('POST', '/globals/ustawienia-sklepu', {
      token: tokenAdmina,
      body: { bezFirmy: { limitKwartalnyGroszy: '10 813,50' } },
    })
    expect(zleWGrupie.status).toBe(400)
    const po = await payload.findGlobal({ slug: 'ustawienia-sklepu', depth: 0 })
    expect(po.darmowaDostawaOdGroszy).toBe(przed.darmowaDostawaOdGroszy)
    expect(po.bezFirmy?.limitKwartalnyGroszy).toBe(przed.bezFirmy?.limitKwartalnyGroszy)

    const dobre = await rest('POST', '/globals/ustawienia-sklepu', {
      token: tokenAdmina,
      body: { darmowaDostawaOdGroszy: 25000 },
    })
    expect(dobre.status).toBe(200)
    expect(
      (await payload.findGlobal({ slug: 'ustawienia-sklepu', depth: 0 })).darmowaDostawaOdGroszy,
    ).toBe(25000)
  })
})
