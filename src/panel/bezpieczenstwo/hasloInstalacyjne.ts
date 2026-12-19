/**
 * Czy konto nadal używa hasła z instalacji (`SEED_ADMIN_PASSWORD` albo `ADMIN_HASLO` z `.env`)?
 *
 * Sprawdzenie odbywa się tylko na serwerze: hasło z `.env` jest przeliczane tą samą funkcją
 * (PBKDF2-SHA256) i solą, którymi Payload zapisał hasło konta, a wynik porównywany w stałym czasie.
 * Do przeglądarki trafia wyłącznie odpowiedź tak/nie. Wynik jest pamiętany dla danego skrótu
 * hasła, więc liczenie (kilkaset milisekund) odbywa się raz, a nie przy każdym wejściu do panelu.
 */
import crypto from 'crypto'
import type { Payload } from 'payload'

import { haslaZInstalacji } from '@/lib/bezpieczenstwo/srodowisko.mjs'
import type { IdDokumentu } from '@/lib/zamowienie/typy'

/** Formaty skrótu hasła Payload 3.96 (`auth/strategies/local/generatePasswordSaltHash`). */
const FORMATY = [
  { prefiks: 'pbkdf2-sha256-100k-v1:', iteracje: 100_000, dlugosc: 32 },
  { prefiks: 'pbkdf2-sha256-v1:', iteracje: 600_000, dlugosc: 32 },
] as const
const STARY_FORMAT = { prefiks: '', iteracje: 25_000, dlugosc: 512 } as const
const WZOR_HEX = /^[0-9a-f]+$/i

const pamiec = new Map<string, boolean>()
const MAKS_WPISOW_PAMIECI = 50

function pbkdf2(haslo: string, sol: string, iteracje: number, dlugosc: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.pbkdf2(haslo, sol, iteracje, dlugosc, 'sha256', (blad, klucz) =>
      blad ? reject(blad) : resolve(klucz),
    )
  })
}

export async function czyHasloPasuje(
  haslo: string,
  sol: string,
  zapisany: string,
): Promise<boolean> {
  const format = FORMATY.find((f) => zapisany.startsWith(f.prefiks)) ?? STARY_FORMAT
  const skrot = zapisany.slice(format.prefiks.length)
  if (!WZOR_HEX.test(skrot) || skrot.length !== format.dlugosc * 2) return false
  const policzony = await pbkdf2(haslo, sol, format.iteracje, format.dlugosc)
  const oczekiwany = Buffer.from(skrot, 'hex')
  return policzony.length === oczekiwany.length && crypto.timingSafeEqual(policzony, oczekiwany)
}

/**
 * `true`, gdy konto ma hasło równe `SEED_ADMIN_PASSWORD` albo `ADMIN_HASLO` (obie zmienne czyta
 * instalacja). Bez nich w `.env` nie ma z czym porównać — zwraca `false`. Błąd sprawdzenia też
 * daje `false` (i wpis w logu): ostrzeżenie jest pomocą, nie może zablokować panelu.
 */
export async function czyHasloZInstalacji(
  payload: Payload,
  idKonta: IdDokumentu,
): Promise<boolean> {
  for (const haslo of haslaZInstalacji(process.env)) {
    if (await czyKontoMaHaslo(payload, idKonta, haslo)) return true
  }
  return false
}

async function czyKontoMaHaslo(
  payload: Payload,
  idKonta: IdDokumentu,
  hasloInstalacyjne: string,
): Promise<boolean> {
  try {
    const konto = (await payload.findByID({
      collection: 'users',
      id: idKonta,
      depth: 0,
      overrideAccess: true,
      showHiddenFields: true,
      disableErrors: true,
    })) as { hash?: string | null; salt?: string | null } | null
    if (!konto?.hash || !konto.salt) return false

    const klucz = crypto
      .createHash('sha256')
      .update(`${String(idKonta)}:${konto.hash}:${hasloInstalacyjne}`)
      .digest('hex')
    const znany = pamiec.get(klucz)
    if (znany !== undefined) return znany

    const wynik = await czyHasloPasuje(hasloInstalacyjne, konto.salt, konto.hash)
    if (pamiec.size >= MAKS_WPISOW_PAMIECI) pamiec.clear()
    pamiec.set(klucz, wynik)
    return wynik
  } catch (blad) {
    payload.logger.warn({
      err: blad,
      msg: 'Nie udało się sprawdzić, czy konto ma hasło z instalacji.',
    })
    return false
  }
}
