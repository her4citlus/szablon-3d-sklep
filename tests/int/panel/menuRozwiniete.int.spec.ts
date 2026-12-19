// @vitest-environment jsdom
/**
 * Menu panelu na szerokim ekranie: Payload zwija je przy szerokości do 1440 px włącznie (punkt
 * `l: (max-width: 1440px)` w `@payloadcms/ui/dist/providers/Root`, efekt w `elements/Nav/context.js`),
 * więc na typowym ekranie 1440×900 sprzedawca widział po zalogowaniu zwinięte menu. `MenuRozwiniete`
 * rozwija je od `SZEROKI_EKRAN`, chyba że sprzedawca sam je zwinął (zapisane `open: false`).
 * Plik `.ts` (wzorzec testów), więc bez JSX — komponenty przez `createElement`.
 */
import { act, cleanup, render } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const setNavOpen = vi.fn()
const getPreference = vi.fn()
let hydrated = true

vi.mock('@payloadcms/ui', () => ({
  useNav: () => ({ hydrated, setNavOpen }),
  usePreferences: () => ({ getPreference }),
}))

import { czyRozwinacMenu, MenuRozwiniete, SZEROKI_EKRAN } from '@/panel/wyglad/MenuRozwiniete'

function ekran(szeroki: boolean) {
  window.matchMedia = vi.fn().mockImplementation((zapytanie: string) => ({
    matches: zapytanie === SZEROKI_EKRAN && szeroki,
    media: zapytanie,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
}

async function pokaz() {
  render(createElement(MenuRozwiniete, null, createElement('p', null, 'treść')))
  await act(async () => {
    await vi.runAllTimersAsync()
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  hydrated = true
  setNavOpen.mockReset()
  getPreference.mockReset().mockResolvedValue(undefined)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('czyRozwinacMenu', () => {
  it('szeroki ekran bez zapisanego wyboru: rozwinięte', () => {
    expect(czyRozwinacMenu(true, undefined)).toBe(true)
    expect(czyRozwinacMenu(true, { open: true })).toBe(true)
  })

  it('sprzedawca sam zwinął menu albo ekran jest wąski: bez zmian', () => {
    expect(czyRozwinacMenu(true, { open: false })).toBe(false)
    expect(czyRozwinacMenu(false, undefined)).toBe(false)
  })

  it('dziwna wartość preferencji nie blokuje rozwinięcia', () => {
    expect(czyRozwinacMenu(true, 'open')).toBe(true)
    expect(czyRozwinacMenu(true, { open: 'nie' })).toBe(true)
  })
})

describe('MenuRozwiniete', () => {
  it('ekran 1440 px: rozwija menu po zwinięciu przez Payload', async () => {
    ekran(true)
    await pokaz()
    expect(setNavOpen).toHaveBeenCalledWith(true)
  })

  it('wąski ekran: nie rusza menu', async () => {
    ekran(false)
    await pokaz()
    expect(setNavOpen).not.toHaveBeenCalled()
  })

  it('zapisane „zwinięte”: nie rusza menu', async () => {
    ekran(true)
    getPreference.mockResolvedValue({ open: false })
    await pokaz()
    expect(setNavOpen).not.toHaveBeenCalled()
  })

  it('przed hydratacją nic nie robi (Payload dopiero ustala stan menu)', async () => {
    ekran(true)
    hydrated = false
    await pokaz()
    expect(setNavOpen).not.toHaveBeenCalled()
  })
})
