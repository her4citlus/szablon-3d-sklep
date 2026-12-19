/**
 * Podpis HMAC-SHA256 w stylu Stripe: nagłówek `t=<sekundy>,v1=<hex>`, podpisywany tekst `<t>.<ciało>`.
 * Używa go dostawca testowy; ten sam schemat może posłużyć własnej bramce.
 */
import { createHmac, timingSafeEqual } from 'crypto'

/** Ile sekund może mieć podpis, zanim zostanie uznany za powtórkę starego żądania. */
export const TOLERANCJA_PODPISU_S = 300

export function podpiszHmac(
  sekret: string,
  cialo: string,
  czasS = Math.floor(Date.now() / 1000),
): string {
  const podpis = createHmac('sha256', sekret).update(`${czasS}.${cialo}`).digest('hex')
  return `t=${czasS},v1=${podpis}`
}

/** Porównanie w stałym czasie; różna długość = fałsz. */
export function rowneBezpiecznie(a: string, b: string): boolean {
  const ba = Buffer.from(a)
  const bb = Buffer.from(b)
  return ba.length === bb.length && timingSafeEqual(ba, bb)
}

export function sprawdzPodpisHmac(
  sekret: string,
  cialo: string,
  naglowek: string | null,
  terazS = Math.floor(Date.now() / 1000),
): boolean {
  if (!sekret || !naglowek) return false
  const czesci = new Map<string, string>()
  for (const kawalek of naglowek.split(',')) {
    const [klucz, ...reszta] = kawalek.trim().split('=')
    if (klucz && reszta.length) czesci.set(klucz, reszta.join('='))
  }
  const t = Number(czesci.get('t'))
  const v1 = czesci.get('v1')
  if (!Number.isInteger(t) || !v1 || !/^[a-f0-9]{64}$/.test(v1)) return false
  if (Math.abs(terazS - t) > TOLERANCJA_PODPISU_S) return false
  const oczekiwany = createHmac('sha256', sekret).update(`${t}.${cialo}`).digest('hex')
  return rowneBezpiecznie(oczekiwany, v1)
}
