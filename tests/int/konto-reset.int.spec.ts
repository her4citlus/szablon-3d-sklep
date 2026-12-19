// @vitest-environment node
/**
 * Strona `/reset-hasla/<token>` sprawdza token przed pokazaniem formularza (src/lib/sklep/resetHasla.ts).
 * Nieważny, wygasły albo wykorzystany odnośnik daje stronę „Ten odnośnik już nie działa” — ta sama
 * dla każdego powodu, bez zdradzania, czy konto istnieje.
 */
import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { czyTokenResetuWazny, tokenResetuZAdresu } from '@/lib/sklep/resetHasla'
import { nowyKlient, payloadTestowy } from '../helpers/zamowienia'

let payload: Payload

beforeAll(async () => {
  payload = await payloadTestowy()
})

async function tokenDla(email: string): Promise<string> {
  const token = await payload.forgotPassword({
    collection: 'users',
    data: { email },
    disableEmail: true,
  })
  if (typeof token !== 'string') throw new Error('Payload nie zwrócił tokenu resetu')
  return token
}

describe('czyTokenResetuWazny', () => {
  it('świeży token z „Nie pamiętasz hasła” jest ważny', async () => {
    const klient = await nowyKlient(payload, 'reset-wazny')
    expect(await czyTokenResetuWazny(payload, await tokenDla(klient.email))).toBe(true)
  })

  it('token po terminie jest nieważny', async () => {
    const klient = await nowyKlient(payload, 'reset-wygasly')
    const token = await tokenDla(klient.email)
    await payload.update({
      collection: 'users',
      id: klient.id,
      data: { resetPasswordExpiration: new Date(Date.now() - 1000).toISOString() },
      overrideAccess: true,
    })
    expect(await czyTokenResetuWazny(payload, token)).toBe(false)
  })

  it('token wykorzystany do zmiany hasła jest nieważny', async () => {
    const klient = await nowyKlient(payload, 'reset-zuzyty')
    const token = await tokenDla(klient.email)
    await payload.resetPassword({
      collection: 'users',
      data: { token, password: 'Nowe-Haslo-Testowe-2026' }, // gitleaks:allow (hasło tylko do testu)
      overrideAccess: true,
    })
    expect(await czyTokenResetuWazny(payload, token)).toBe(false)
  })

  it.each([
    ['nieistniejący', 'a'.repeat(40)],
    ['pusty', ''],
    ['za długi', 'a'.repeat(300)],
    ['ze znakami spoza tokenu', "x' OR 1=1 --"],
    ['z ukośnikiem', 'abc/def'],
  ])('token %s jest nieważny', async (_opis, token) => {
    expect(await czyTokenResetuWazny(payload, token)).toBe(false)
  })
})

describe('tokenResetuZAdresu', () => {
  it('przepuszcza token w formacie Payload (litery, cyfry)', () => {
    expect(tokenResetuZAdresu('0123abcdef'.repeat(4))).toBe('0123abcdef'.repeat(4))
  })

  it.each([
    ['brak', undefined],
    ['tablica', ['a', 'b']],
    ['pusty', ''],
    ['z ukośnikiem', 'a/b'],
    ['z kropkami', '..'],
    ['za długi', 'a'.repeat(300)],
  ])('odrzuca token: %s', (_opis, wartosc) => {
    expect(tokenResetuZAdresu(wartosc)).toBeNull()
  })
})
