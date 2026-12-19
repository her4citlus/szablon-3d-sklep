import { randomBytes } from 'node:crypto'

import { expect, test } from '@playwright/test'

import { wejdz, wymagaj } from '../pomocnicze/kontrakt'

/**
 * Nieważny odnośnik do nowego hasła (docs/TESTY.md, `reset-niewazny`): jedna strona dla każdego
 * powodu, HTTP 200 (bez 404), z odnośnikiem do wysłania nowego i do logowania. Token w poprawnym
 * formacie (40 znaków szesnastkowych, jak w Payload), ale losowy — w bazie go nie ma.
 */

const losowyToken = (): string => randomBytes(20).toString('hex')

test('nieważny token w ścieżce: strona reset-niewazny i przejście do wysłania nowego odnośnika', async ({
  page,
}) => {
  await wejdz(page, `/reset-hasla/${losowyToken()}`)
  const niewazny = await wymagaj(page, 'reset-niewazny', 'nieważny odnośnik do nowego hasła')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ten odnośnik już nie działa')
  // Formularza nowego hasła nie ma.
  await expect(page.locator('input[type="password"]')).toHaveCount(0)

  await expect(niewazny.getByRole('link', { name: 'Zaloguj się' })).toHaveAttribute(
    'href',
    '/logowanie',
  )
  const wyslijNowy = niewazny.getByRole('link', { name: 'Wyślij nowy odnośnik' })
  await expect(wyslijNowy).toHaveAttribute('href', '/zapomnialem-hasla')
  await wyslijNowy.click()
  await expect(page).toHaveURL(/\/zapomnialem-hasla$/)
  await expect(page.getByLabel('E-mail')).toBeVisible()
})

test('odnośnik w zapisie ?token=: zły format od razu reset-niewazny, poprawny format przekierowuje', async ({
  page,
}) => {
  await wejdz(page, '/reset-hasla?token=to-nie-jest-token')
  await wymagaj(page, 'reset-niewazny', 'token w złym formacie')
  await expect(page).toHaveURL(/\/reset-hasla\?token=/)

  const token = losowyToken()
  await wejdz(page, `/reset-hasla?token=${token}`)
  await expect(page, 'Token w poprawnym formacie przechodzi na /reset-hasla/[token]').toHaveURL(
    new RegExp(`/reset-hasla/${token}$`),
  )
  await wymagaj(page, 'reset-niewazny', 'losowy token w poprawnym formacie')
})
