/**
 * Skutki opłacenia zamówienia, wspólne dla webhooka i ręcznego oznaczenia w panelu:
 * transakcje zamówienia oczekujące na płatność → „succeeded”, e-mail do klienta.
 *
 * Wywołuje je strona, która wykonała przejście stanu, a powtórzony webhook dostawcy — gdy skutki
 * zostały niedokończone (`src/platnosci/przejscieStanu.ts`). Dlatego każdy krok jest powtarzalny:
 * - transakcje: warunek „otwarte” — zamknięta transakcja się nie zmienia;
 * - e-mail: przed wysyłką zajmujemy znacznik `emailOplaceniaO` jednym warunkowym UPDATE
 *   (`WHERE emailOplaceniaO IS NULL`), więc z równoległych wywołań wysyła najwyżej jedno. Po błędzie
 *   wysyłki znacznik jest zwalniany, żeby powtórka mogła spróbować jeszcze raz;
 * - gdy wszystko się udało: znacznik `skutkiOplaceniaO`. Jego brak przy stanie „Opłacone” znaczy,
 *   że skutki są do dokończenia.
 */
import { and, eq, isNull } from '@payloadcms/db-sqlite/drizzle'
import type { SQLiteAdapter } from '@payloadcms/db-sqlite'
import type { Payload, PayloadRequest } from 'payload'

import { przywrocUzycieKodu } from '@/lib/kody/uzycie'
import { zamknijOtwartePlatnosci } from '@/platnosci/zamykaniePlatnosci'
import type { IdDokumentu } from './typy'
import { powiadomDiscordOWplacie } from './discord'
import { wyslijPoOplaceniu } from './poczta'

/**
 * `wykonane` — wszystkie skutki są zrobione (znacznik zapisany);
 * `w-toku` — e-mail wysyła właśnie inne wywołanie (albo wysłało), tu nie ma nic więcej do zrobienia;
 * `blad` — któryś skutek się nie udał; powtórka webhooka go dokończy.
 */
export type WynikSkutkow = 'wykonane' | 'w-toku' | 'blad'

function tabelaZamowien(payload: Payload) {
  const adapter = payload.db as unknown as SQLiteAdapter
  const tabela = adapter.tables.orders
  if (!tabela) throw new Error('Brak tabeli orders w adapterze bazy')
  return { adapter, tabela }
}

/** `true`, gdy to wywołanie zajęło prawo do wysłania e-maila o opłaceniu. */
async function zajmijEmail(payload: Payload, zamowienieId: IdDokumentu): Promise<boolean> {
  const { adapter, tabela } = tabelaZamowien(payload)
  const zmienione = await adapter.drizzle
    .update(tabela)
    .set({ emailOplaceniaO: new Date().toISOString() })
    .where(and(eq(tabela.id, zamowienieId), isNull(tabela.emailOplaceniaO)))
    .returning({ id: tabela.id })
  return zmienione.length === 1
}

async function zwolnijEmail(payload: Payload, zamowienieId: IdDokumentu): Promise<void> {
  const { adapter, tabela } = tabelaZamowien(payload)
  await adapter.drizzle
    .update(tabela)
    .set({ emailOplaceniaO: null })
    .where(eq(tabela.id, zamowienieId))
}

async function oznaczWykonane(payload: Payload, zamowienieId: IdDokumentu): Promise<void> {
  const { adapter, tabela } = tabelaZamowien(payload)
  await adapter.drizzle
    .update(tabela)
    .set({ skutkiOplaceniaO: new Date().toISOString() })
    .where(eq(tabela.id, zamowienieId))
}

/**
 * Po tym czasie zajęty znacznik e-maila uznajemy za wysłany: wysyłka trwa najwyżej kilkadziesiąt
 * sekund (limity SMTP), a błąd zwalnia znacznik. Młodszy znacznik może być jeszcze w trakcie.
 */
const EMAIL_W_TOKU_MS = 5 * 60 * 1000

/** E-mail o opłaceniu najwyżej raz: `wykonane` (wyszedł), `w-toku` (wysyła inne wywołanie), `blad`. */
async function emailRaz(
  payload: Payload,
  zamowienieId: IdDokumentu,
  req: PayloadRequest | undefined,
): Promise<WynikSkutkow> {
  if (!(await zajmijEmail(payload, zamowienieId))) {
    const { emailOplaceniaO } = await payload.findByID({
      collection: 'orders',
      id: zamowienieId,
      depth: 0,
      overrideAccess: true,
      select: { emailOplaceniaO: true },
      req,
    })
    const od = emailOplaceniaO ? Date.now() - new Date(emailOplaceniaO).getTime() : 0
    return od > EMAIL_W_TOKU_MS ? 'wykonane' : 'w-toku'
  }
  const zamowienie = await payload.findByID({
    collection: 'orders',
    id: zamowienieId,
    depth: 0,
    overrideAccess: true,
    req,
  })
  if (await wyslijPoOplaceniu(payload, zamowienie)) {
    // Powiadomienie sprzedawcy razem z e-mailem: znacznik e-maila pilnuje, żeby powtórka webhooka
    // nie wysłała go drugi raz. Błąd Discorda nie zmienia wyniku (funkcja sama go loguje).
    await powiadomDiscordOWplacie(payload, zamowienie)
    return 'wykonane'
  }
  await zwolnijEmail(payload, zamowienieId)
  return 'blad'
}

export async function poOplaceniu(
  payload: Payload,
  zamowienieId: IdDokumentu,
  opcje: {
    req?: PayloadRequest
    idPlatnosci?: string
    /** Przywrócenie anulowanego zamówienia: wpłata przyszła poza bramką (np. spóźniony przelew),
     * więc zamykamy też transakcje, które zdążyły wygasnąć albo zostały oznaczone jako nieudane. */
    zAnulowanego?: boolean
    /** Wcześniejszy skutek (np. zapis szczegółów płatności) się nie udał — nie zapisuj znacznika. */
    poprzednieNieudane?: boolean
  } = {},
): Promise<WynikSkutkow> {
  const otwarte = opcje.zAnulowanego
    ? ['pending', 'processing', 'expired', 'failed']
    : ['pending', 'processing']
  const id = String(zamowienieId)
  // Ręczne opłacenie (bez id płatności od dostawcy): zamknij otwartą sesję, żeby klient nie zapłacił drugi raz.
  if (!opcje.idPlatnosci) await zamknijOtwartePlatnosci(payload, zamowienieId)
  let transakcje = true
  try {
    await payload.update({
      collection: 'transactions',
      where: {
        and: [
          { order: { equals: zamowienieId } },
          { status: { in: otwarte } },
          ...(opcje.idPlatnosci ? [{ idPlatnosci: { equals: opcje.idPlatnosci } }] : []),
        ],
      },
      data: { status: 'succeeded' },
      overrideAccess: true,
      depth: 0,
      req: opcje.req,
    })
    // Anulowanie oddało użycie kodu; opłacone zamówienie znów się liczy (krok powtarzalny).
    if (opcje.zAnulowanego) await przywrocUzycieKodu(payload, zamowienieId)
  } catch (blad) {
    // Zamówienie jest już opłacone; błąd dotyczy tylko skutków ubocznych — logujemy, nie cofamy.
    transakcje = false
    payload.logger.error({ err: blad, msg: `Zamówienie ${id}: opłacone, transakcje niezamknięte.` })
  }
  let email: WynikSkutkow = 'blad'
  try {
    email = await emailRaz(payload, zamowienieId, opcje.req)
  } catch (blad) {
    payload.logger.error({
      err: blad,
      msg: `Zamówienie ${id}: opłacone, e-mail do klienta nie wyszedł.`,
    })
  }
  if (!transakcje || email === 'blad' || opcje.poprzednieNieudane) return 'blad'
  if (email === 'w-toku') return 'w-toku'
  try {
    await oznaczWykonane(payload, zamowienieId)
  } catch (blad) {
    payload.logger.error({
      err: blad,
      msg: `Zamówienie ${id}: nie zapisano znacznika skutków opłacenia.`,
    })
    return 'blad'
  }
  return 'wykonane'
}
