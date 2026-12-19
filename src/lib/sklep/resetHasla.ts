/**
 * Odnośnik z e-maila „Ustaw nowe hasło” (`/reset-hasla/<token>`, src/collections/Users/resetHasla.ts).
 * Strona sprawdza token przed pokazaniem formularza, tym samym warunkiem co Payload przy zmianie
 * hasła (token zgodny i termin w przyszłości). Wynik to tylko tak/nie — strona nie mówi, czy konto
 * istnieje ani dlaczego odnośnik przestał działać.
 */
import type { Payload } from 'payload'

/** Payload tworzy token jako 40 znaków szesnastkowych; zapas na inne wersje, bez znaków spoza [A-Za-z0-9]. */
const WZOR_TOKENU = /^[A-Za-z0-9]{16,128}$/

/** Token z parametru adresu albo `null`, gdy nie może być tokenem resetu. */
export function tokenResetuZAdresu(wartosc: unknown): string | null {
  return typeof wartosc === 'string' && WZOR_TOKENU.test(wartosc) ? wartosc : null
}

export async function czyTokenResetuWazny(payload: Payload, token: string): Promise<boolean> {
  if (!tokenResetuZAdresu(token)) return false
  const wynik = await payload.find({
    collection: 'users',
    where: {
      and: [
        { resetPasswordToken: { equals: token } },
        { resetPasswordExpiration: { greater_than: new Date().toISOString() } },
      ],
    },
    limit: 1,
    depth: 0,
    pagination: false,
    overrideAccess: true,
    select: {},
  })
  return wynik.docs.length > 0
}
