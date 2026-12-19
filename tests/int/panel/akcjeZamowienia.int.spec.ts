// @vitest-environment jsdom
/**
 * Przyciski zmiany stanu zamówienia (pulpit i widok zamówienia): „Oznacz jako opłacone” zawsze
 * pyta o potwierdzenie z kwotą i numerem, drugie kliknięcie tuż po otwarciu pytania nic nie robi,
 * a po zmianie stanu na pulpicie przyciski są przez chwilę nieaktywne.
 * Plik `.ts` (wzorzec testów), więc bez JSX — komponenty przez `createElement`.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@payloadcms/ui', () => ({
  Button: ({
    children,
    disabled,
    onClick,
  }: {
    children: ReactNode
    disabled?: boolean
    onClick?: () => void
  }) => createElement('button', { type: 'button', disabled, onClick }, children),
  toast: { success: vi.fn() },
}))

const odswiez = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: odswiez }) }))

import { AkcjeZamowienia } from '@/panel/zamowienie/AkcjeZamowienia'
import type { StatusZamowienia } from '@/lib/zamowienie/statusy'

const zapytania = vi.fn()

function pokaz(dozwolone: StatusZamowienia[], tryb: 'pelny' | 'skrot', czyPrzelew = true) {
  return render(
    createElement(AkcjeZamowienia, {
      zamowienieId: 56,
      numer: 'W-2026-0056',
      kwotaGrosze: 10599,
      dozwolone,
      czyPrzelew,
      tryb,
    }),
  )
}

const przycisk = (nazwa: RegExp) => screen.getByRole('button', { name: nazwa })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  zapytania.mockReset()
  zapytania.mockResolvedValue(new Response('{}', { status: 200 }))
  vi.stubGlobal('fetch', zapytania)
  odswiez.mockReset()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('oznaczenie wpłaty', () => {
  it('pierwsze kliknięcie tylko pyta: numer i kwota w pytaniu, bez zapytania do serwera', () => {
    pokaz(['oplacone', 'anulowane'], 'skrot')
    fireEvent.click(przycisk(/opłacone/i))
    expect(zapytania).not.toHaveBeenCalled()
    const pytanie = screen.getByText(/Potwierdzasz, że wpłata/)
    expect(pytanie.textContent).toContain('105,99')
    expect(pytanie.textContent).toContain('W-2026-0056')
    expect(przycisk(/Tak, wpłata jest na koncie/)).toBeTruthy()
  })

  it('podwójne kliknięcie nie zatwierdza; świadome „Tak” wysyła jedno przejście', async () => {
    pokaz(['oplacone', 'anulowane'], 'skrot')
    fireEvent.click(przycisk(/opłacone/i))
    // Drugie kliknięcie podwójnego kliknięcia trafia w pytanie, które właśnie się otworzyło.
    fireEvent.click(przycisk(/Tak, wpłata jest na koncie/))
    expect(zapytania).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(600)
    })
    await act(async () => {
      fireEvent.click(przycisk(/Tak, wpłata jest na koncie/))
    })
    expect(zapytania).toHaveBeenCalledTimes(1)
    expect(JSON.parse(String(zapytania.mock.calls[0]?.[1]?.body))).toEqual({ na: 'oplacone' })
  })

  it('płatność online: to samo pytanie i ostrzeżenie o operatorze', () => {
    pokaz(['oplacone', 'anulowane'], 'pelny', false)
    fireEvent.click(przycisk(/opłacone/i))
    expect(screen.getByText(/operator płatności sam oznaczy/)).toBeTruthy()
    expect(screen.getByText(/Potwierdzasz, że wpłata/)).toBeTruthy()
  })

  it('„Wróć” zamyka pytanie bez zmiany stanu', () => {
    pokaz(['oplacone', 'anulowane'], 'skrot')
    fireEvent.click(przycisk(/opłacone/i))
    fireEvent.click(przycisk(/Wróć/))
    expect(zapytania).not.toHaveBeenCalled()
    expect(przycisk(/opłacone/i)).toBeTruthy()
  })
})

/**
 * Ręcznie anulowane zamówienie wraca do „Opłacone” tylko ze znacznikiem wpłaty do wyjaśnienia,
 * a ten zapisuje wyłącznie webhook operatora płatności online (`czyMoznaPrzywrocic`,
 * `src/platnosci/wplataPoAnulowaniu.ts`). Przelew nie ma webhooka, więc tam anulowanie jest ostateczne.
 */
describe('pytanie o anulowanie', () => {
  const opis = () =>
    screen.getByRole('group', { name: 'Potwierdzenie anulowania' }).textContent ?? ''

  it('przelew: anulowania nie da się cofnąć', () => {
    pokaz(['oplacone', 'anulowane'], 'pelny', true)
    fireEvent.click(przycisk(/Anuluj/))
    expect(opis()).toMatch(/nie da się cofnąć/)
    expect(opis()).not.toMatch(/zgłosi|przywrócisz/)
    expect(opis()).toMatch(/e-mail/)
  })

  it('płatność online: można przywrócić, gdy operator zgłosi wpłatę', () => {
    pokaz(['w-druku', 'anulowane'], 'pelny', false)
    fireEvent.click(przycisk(/Anuluj/))
    expect(opis()).toMatch(/operator płatności zgłosi/)
    expect(opis()).toMatch(/Opłacone/)
    expect(opis()).not.toMatch(/nie da się przywrócić\./)
  })
})

describe('blokada po zmianie stanu na pulpicie', () => {
  it('następny krok jest przez chwilę nieaktywny, potem znów działa', async () => {
    const widok = pokaz(['w-druku', 'anulowane'], 'skrot')
    await act(async () => {
      fireEvent.click(przycisk(/druku/i))
    })
    expect(zapytania).toHaveBeenCalledTimes(1)
    expect(odswiez).toHaveBeenCalled()

    // Serwer odświeżył pulpit: na tym samym miejscu jest przycisk następnego kroku.
    widok.rerender(
      createElement(AkcjeZamowienia, {
        zamowienieId: 56,
        numer: 'W-2026-0056',
        kwotaGrosze: 10599,
        dozwolone: ['wyslane', 'anulowane'],
        czyPrzelew: true,
        tryb: 'skrot',
      }),
    )
    const nastepny = przycisk(/wysłane/i) as HTMLButtonElement
    expect(nastepny.disabled).toBe(true)
    fireEvent.click(nastepny)
    expect(screen.queryByRole('group', { name: 'Dane przesyłki' })).toBeNull()

    act(() => {
      vi.advanceTimersByTime(1600)
    })
    expect((przycisk(/wysłane/i) as HTMLButtonElement).disabled).toBe(false)
  })
})
