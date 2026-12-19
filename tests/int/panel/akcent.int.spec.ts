// @vitest-environment node
/**
 * Kolor akcentu w ustawieniach sklepu: zapis odrzuca kolor, na którym żaden tekst (tusz ani biel)
 * nie ma kontrastu 4,5:1 — panel wcześniej tylko ostrzegał — i własny kolor, który ma mniej niż 3:1
 * do tła strony w motywie jasnym albo nocnym (klient przełącza motyw sam, więc liczą się oba).
 */
import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { TLO_JASNE, TLO_NOCNE, akcentNaTlach } from '@/lib/sklep/kontrast'
import { AKCENTY } from '@/lib/sklep/stale'
import { walidujAkcent } from '@/panel/walidacje'
import { payloadTestowy } from '../../helpers/zamowienia'

let payload: Payload

beforeAll(async () => {
  payload = await payloadTestowy()
})

describe('walidacja koloru akcentu', () => {
  it('gotowe akcenty i własny kolor odcinający się od obu teł przechodzą', () => {
    for (const { hex } of AKCENTY) expect(walidujAkcent(hex)).toBe(true)
    // Biały tekst 5,17:1; do jasnego tła 4,57:1, do nocnego 3,74:1.
    expect(walidujAkcent('#2563EB')).toBe(true)
    // Ciemny tekst 4,95:1; do jasnego tła 3,17:1, do nocnego 5,40:1.
    expect(walidujAkcent('#E8590C')).toBe(true)
  })

  it('własny kolor zlewający się z tłem sklepu: komunikat z motywem i wynikiem', () => {
    // Bladożółty: tekst na nim czytelny (14,26:1), ale na kremowym tle prawie niewidoczny (1,10:1).
    const blady = walidujAkcent('#FFE680')
    expect(typeof blady).toBe('string')
    expect(blady).toContain('jasn')
    expect(blady).toContain('1,10:1')
    expect(blady).toContain('3:1')
    // Ciemny granat: znika na nocnym tle (1,34:1).
    const ciemny = walidujAkcent('#1A2B3C')
    expect(ciemny).toContain('nocn')
    expect(ciemny).toContain('1,34:1')
  })

  it('za słaby kontrast: komunikat z wynikiem i wymaganym minimum', () => {
    const wynik = walidujAkcent('#7A7A7A')
    expect(typeof wynik).toBe('string')
    expect(wynik).toContain('4,29:1')
    expect(wynik).toContain('4,5:1')
  })

  it('zły format i brak koloru: dotychczasowe komunikaty', () => {
    expect(walidujAkcent('czerwony')).toMatch(/#RRGGBB/)
    expect(walidujAkcent('')).toMatch(/Wybierz kolor/)
  })

  it('akcentNaTlach: kontrast z tłem jasnym i nocnym; gotowe kolory przechodzą w motywie nocnym', () => {
    const tla = akcentNaTlach('#FFE680')
    expect(tla.map((t) => t.motyw)).toEqual(['jasny', 'nocny'])
    expect(tla[0]).toMatchObject({ tlo: TLO_JASNE, wystarczajacy: false })
    expect(tla[1]).toMatchObject({ tlo: TLO_NOCNE, wystarczajacy: true })
    for (const { hex } of AKCENTY) {
      expect(akcentNaTlach(hex).find((t) => t.motyw === 'nocny')?.wystarczajacy).toBe(true)
    }
    // Udokumentowany wyjątek: w motywie jasnym 4 z 5 gotowych kolorów mają mniej niż 3:1 do tła
    // (paleta z docs/KIERUNEK.md; elementy wymagające 3:1 mają w witrynie osobny `--pierscien`).
    const jasneSlabe = AKCENTY.filter(
      ({ hex }) => !akcentNaTlach(hex).find((t) => t.motyw === 'jasny')?.wystarczajacy,
    ).map((a) => a.hex)
    expect(jasneSlabe).toEqual(['#FF5B24', '#FFC421', '#1FA971', '#FF6FAE'])
  })

  it('zapis ustawień z kolorem zlewającym się z tłem jest odrzucany', async () => {
    const przed = await payload.findGlobal({
      slug: 'ustawienia-sklepu',
      depth: 0,
      overrideAccess: true,
    })
    await expect(
      payload.updateGlobal({
        slug: 'ustawienia-sklepu',
        data: { akcent: '#ffe680' },
        overrideAccess: true,
      }),
    ).rejects.toThrow()
    const po = await payload.findGlobal({
      slug: 'ustawienia-sklepu',
      depth: 0,
      overrideAccess: true,
    })
    expect(po.akcent).toBe(przed.akcent)
  })

  it('zapis ustawień z kolorem o za słabym kontraście jest odrzucany, poprzedni kolor zostaje', async () => {
    const przed = await payload.findGlobal({
      slug: 'ustawienia-sklepu',
      depth: 0,
      overrideAccess: true,
    })
    await expect(
      payload.updateGlobal({
        slug: 'ustawienia-sklepu',
        data: { akcent: '#7a7a7a' },
        overrideAccess: true,
      }),
    ).rejects.toThrow()
    const po = await payload.findGlobal({
      slug: 'ustawienia-sklepu',
      depth: 0,
      overrideAccess: true,
    })
    expect(po.akcent).toBe(przed.akcent)
  })
})
