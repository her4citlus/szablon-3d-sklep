import { APIError, type CollectionBeforeOperationHook } from 'payload'

import {
  KOMUNIKAT_LIMITU,
  adresKlienta,
  sprawdzLimit,
  type RodzajLimitu,
} from '@/lib/bezpieczenstwo/limitProb'

const RODZAJE: Partial<Record<string, RodzajLimitu>> = {
  login: 'logowanie',
  create: 'rejestracja',
  forgotPassword: 'resetHasla',
  resetPassword: 'resetHasla',
}

/**
 * Limit prób logowania, rejestracji i resetu hasła z jednego adresu IP (REST; GraphQL jest wyłączony).
 * Wywołania z lokalnego API (seed, kod serwera) nie są liczone. Limity na konto: `ochronaLogowania`.
 */
export const limitProbKont: CollectionBeforeOperationHook = ({ args, operation, req }) => {
  const rodzaj = RODZAJE[operation]
  if (!rodzaj || req.payloadAPI === 'local') return args
  const wynik = sprawdzLimit(rodzaj, adresKlienta(req.headers))
  if (!wynik.dozwolone) {
    throw new APIError(KOMUNIKAT_LIMITU, 429, { ponowZaS: wynik.ponowZaS }, true)
  }
  return args
}
