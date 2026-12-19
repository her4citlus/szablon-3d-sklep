// @vitest-environment node
/**
 * `dodawanieCzeka` — kiedy „Dodaj do koszyka” czeka na wczytanie albo odłożenie koszyka (wyścig
 * po zamówieniu, `tests/e2e/dodatkowe/konto.spec.ts`). Czysta funkcja, bez bazy i bez serwera.
 */
import { describe, expect, it } from 'vitest'

import { dodawanieCzeka, type StanPrzedDodaniem } from '@/lib/sklep/koszyk'

const KOSZYK = { items: [] }
const ZAMOWIONY = { items: [], purchasedAt: '2026-12-14T10:00:00.000Z' }
const KLIENT_Z_KOSZYKIEM = { cart: { docs: [7] } }
const KLIENT_BEZ_KOSZYKA = { cart: { docs: [] } }

const stan = (zmiany: Partial<StanPrzedDodaniem>): StanPrzedDodaniem => ({
  odkladanie: false,
  koszyk: KOSZYK,
  zalogowany: true,
  klient: KLIENT_Z_KOSZYKIEM,
  koszykWPamieci: false,
  ...zmiany,
})

describe('dodawanieCzeka', () => {
  it('nie czeka, gdy wtyczka trzyma zwykły koszyk, a witryna nic nie odkłada', () => {
    expect(dodawanieCzeka(stan({}))).toBe(false)
    expect(dodawanieCzeka(stan({ zalogowany: false, klient: null }))).toBe(false)
  })

  it('czeka przy odkładaniu i przy koszyku zamówionym', () => {
    expect(dodawanieCzeka(stan({ odkladanie: true }))).toBe(true)
    expect(dodawanieCzeka(stan({ koszyk: ZAMOWIONY }))).toBe(true)
    expect(dodawanieCzeka(stan({ koszyk: ZAMOWIONY, zalogowany: false, klient: null }))).toBe(true)
  })

  it('czeka, dopóki nie wiadomo, czy to gość, czy klient', () => {
    expect(dodawanieCzeka(stan({ zalogowany: undefined, koszyk: undefined }))).toBe(true)
  })

  it('gość: czeka tylko na koszyk zapisany w pamięci przeglądarki', () => {
    const gosc = { zalogowany: false, klient: null, koszyk: undefined }
    expect(dodawanieCzeka(stan({ ...gosc, koszykWPamieci: true }))).toBe(true)
    expect(dodawanieCzeka(stan({ ...gosc, koszykWPamieci: false }))).toBe(false)
  })

  it('klient: czeka na konto z wtyczki i na koszyk z konta, którego wtyczka jeszcze nie wczytała', () => {
    const bezKoszyka = { koszyk: undefined }
    expect(dodawanieCzeka(stan({ ...bezKoszyka, klient: null }))).toBe(true)
    expect(dodawanieCzeka(stan({ ...bezKoszyka, klient: KLIENT_Z_KOSZYKIEM }))).toBe(true)
    expect(dodawanieCzeka(stan({ ...bezKoszyka, klient: KLIENT_BEZ_KOSZYKA }))).toBe(false)
    expect(
      dodawanieCzeka(stan({ ...bezKoszyka, klient: KLIENT_BEZ_KOSZYKA, koszykWPamieci: true })),
    ).toBe(true)
  })
})
