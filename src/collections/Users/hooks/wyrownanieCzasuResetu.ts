/**
 * Prośba o reset hasła trwa tak samo długo, czy konto istnieje, czy nie (`src/lib/bezpieczenstwo/czasResetu.ts`).
 *
 * - `beforeOperation` (forgotPassword, REST): zapisuje chwilę startu w `req.context` i sprawdza,
 *   czy Payload wyśle e-mail. Nie wyśle, gdy konta nie ma albo gdy prosiło o reset przed chwilą
 *   (`forgotPassword.minRequestInterval`, domyślnie 15 s) — wtedy czeka tyle, ile trwa wysyłka.
 * - `afterForgotPassword`: działa tylko po wysyłce; zapisuje, ile trwała cała prośba.
 * Wywołania z lokalnego API (kod serwera) są pomijane.
 */
import type {
  CollectionAfterForgotPasswordHook,
  CollectionBeforeOperationHook,
  CollectionConfig,
} from 'payload'

import { wyrownajCzasResetu, zapiszCzasWysylkiResetu } from '@/lib/bezpieczenstwo/czasResetu'
import { kluczEmail } from '@/lib/bezpieczenstwo/limitProb'

const START = 'startProsbyOReset'
/** Domyślne `minRequestInterval` Payload (`payload/dist/auth/operations/forgotPassword.js`). */
const DOMYSLNY_ODSTEP_PROSB_MS = 15_000

function odstepProsb(kolekcja: CollectionConfig): number {
  const auth = typeof kolekcja.auth === 'object' ? kolekcja.auth : undefined
  const ustawienia = typeof auth?.forgotPassword === 'object' ? auth.forgotPassword : undefined
  return ustawienia?.minRequestInterval ?? DOMYSLNY_ODSTEP_PROSB_MS
}

export const wyrownajCzasProsbyOReset: CollectionBeforeOperationHook = async ({
  args,
  collection,
  operation,
  req,
}) => {
  if (operation !== 'forgotPassword' || req.payloadAPI === 'local') return args
  const email = kluczEmail((args.data as { email?: unknown } | undefined)?.email)
  if (!email) return args
  req.context[START] = performance.now()
  const konto = await req.payload.db.findOne<{
    id: number | string
    resetPasswordRequestedAt?: string | null
  }>({
    collection: collection.slug,
    where: { email: { equals: email } },
    req,
  })
  const ostatnia = konto?.resetPasswordRequestedAt ? Date.parse(konto.resetPasswordRequestedAt) : 0
  const bezWysylki = !konto || Date.now() - ostatnia < odstepProsb(collection)
  if (bezWysylki) await wyrownajCzasResetu()
  return args
}

export const zmierzWysylkeResetu: CollectionAfterForgotPasswordHook = ({ context }) => {
  const start = context?.[START]
  if (typeof start === 'number') zapiszCzasWysylkiResetu(performance.now() - start)
}
