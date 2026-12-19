/**
 * Wpłata potwierdzona przez dostawcę dla zamówienia, które jest już anulowane (A-06) — np. klient
 * zapłacił, zanim doszedł webhook „wygasła”, albo zamówienie anulowano ręcznie.
 *
 * Zamówienia nie wskrzeszamy automatycznie, ale pieniądze nie mogą zniknąć bez śladu:
 * 1. na zamówieniu trwały znacznik `wplataDoWyjasnienia` (kwota, waluta, czas, dostawca, id płatności)
 *    — pole tylko do odczytu, zapisuje je wyłącznie serwer; błąd zapisu = 500 i ponowienie;
 * 2. transakcja → `succeeded` (warunkowo w jednym UPDATE: tylko gdy nie była `succeeded` — powtórzony
 *    webhook nie robi nic drugi raz, a wpłata już rozliczona np. przed ręcznym anulowaniem nie jest
 *    zgłaszana ponownie);
 * 3. e-mail do sprzedawcy na adres z Ustawień sklepu (pole „E-mail kontaktowy”).
 * Sprzedawca zwraca pieniądze u dostawcy albo przywraca zamówienie do „Opłacone” w panelu.
 */
import { and, eq, ne } from '@payloadcms/db-sqlite/drizzle'
import type { SQLiteAdapter } from '@payloadcms/db-sqlite'
import type { Payload } from 'payload'

import { KONTEKST_ZMIANA_SYSTEMOWA } from '@/collections/Zamowienia/hooki'
import { formatujCene } from '@/lib/sklep/waluta'
import { adresPowiadomienSprzedawcy } from '@/lib/zamowienie/poczta'
import type { IdDokumentu } from '@/lib/zamowienie/typy'
import type { Transaction } from '@/payload-types'

interface Wplata {
  zamowienieId: IdDokumentu
  transakcja: Transaction
  dostawca: string
  idPlatnosci: string
  kwotaGrosze: number
  waluta: string
}

async function oznaczTransakcjeJakoWplacona(
  payload: Payload,
  id: Transaction['id'],
): Promise<boolean> {
  const adapter = payload.db as unknown as SQLiteAdapter
  const tabela = adapter.tables.transactions
  if (!tabela) throw new Error('Brak tabeli transactions w adapterze bazy')
  const zmienione = await adapter.drizzle
    .update(tabela)
    .set({ status: 'succeeded', updatedAt: new Date().toISOString() })
    .where(and(eq(tabela.id, id), ne(tabela.status, 'succeeded')))
    .returning({ id: tabela.id })
  return zmienione.length === 1
}

async function powiadomSprzedawce(payload: Payload, numer: string, w: Wplata): Promise<void> {
  const adres = await adresPowiadomienSprzedawcy(
    payload,
    `Wpłata po anulowaniu zamówienia ${numer}`,
  )
  if (!adres) return
  await payload.sendEmail({
    to: adres,
    subject: `Wpłata do wyjaśnienia: anulowane zamówienie ${numer}`,
    text: [
      `Dostawca ${w.dostawca} potwierdził wpłatę ${formatujCene(w.kwotaGrosze)} (${w.waluta}) za zamówienie ${numer},`,
      'które jest już anulowane. Zamówienie pozostało anulowane.',
      '',
      `Id płatności: ${w.idPlatnosci}`,
      '',
      'Zwróć pieniądze klientowi w panelu dostawcy płatności albo — jeśli realizujesz zamówienie —',
      'zmień jego status w panelu sklepu na „Opłacone”.',
    ].join('\n'),
  })
}

/**
 * `true`, gdy to wywołanie odnotowało wpłatę (pierwsze); `false`, gdy była już odnotowana albo
 * rozliczona. Najpierw znacznik, potem transakcja: gdy znacznika nie da się zapisać, funkcja rzuca,
 * transakcja zostaje nierozliczona, a webhook odpowiada 500 — powtórka dostawcy spróbuje jeszcze
 * raz. (Odwrotna kolejność gubiła wpłatę: transakcja „succeeded” zamykała drogę powtórce.)
 */
export async function odnotujWplatePoAnulowaniu(payload: Payload, w: Wplata): Promise<boolean> {
  const zamowienie = await payload.findByID({
    collection: 'orders',
    id: w.zamowienieId,
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
  })
  if (!zamowienie || zamowienie.status !== 'anulowane') return false
  const transakcja = await payload.findByID({
    collection: 'transactions',
    id: w.transakcja.id,
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
    select: { status: true },
  })
  if (!transakcja || transakcja.status === 'succeeded') return false

  const numer = zamowienie.numer ?? String(zamowienie.id)
  await payload.update({
    collection: 'orders',
    id: zamowienie.id,
    data: {
      wplataDoWyjasnienia: {
        kwotaGrosze: w.kwotaGrosze,
        waluta: w.waluta.toUpperCase(),
        otrzymanoO: new Date().toISOString(),
        dostawca: w.dostawca,
        idPlatnosci: w.idPlatnosci,
      },
    },
    overrideAccess: true,
    depth: 0,
    context: { [KONTEKST_ZMIANA_SYSTEMOWA]: true },
  })
  // Z równoległych powtórek dalej idzie tylko ta, która rozliczyła transakcję (jeden e-mail).
  if (!(await oznaczTransakcjeJakoWplacona(payload, w.transakcja.id))) return false
  payload.logger.error({
    msg: `Zamówienie ${numer} jest anulowane, a dostawca ${w.dostawca} potwierdził wpłatę ${w.idPlatnosci}. Odnotowano „wpłatę do wyjaśnienia”.`,
  })
  try {
    await powiadomSprzedawce(payload, numer, w)
  } catch (e) {
    payload.logger.error({
      err: e,
      msg: `Nie wysłano powiadomienia o wpłacie za zamówienie ${numer}.`,
    })
  }
  return true
}
