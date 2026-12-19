/**
 * Sprawy po przyjęciu płatności, które NIE zmieniają stanu zamówienia, ale nie mogą zniknąć w logu:
 * - zwrot, nieudany zwrot i spór (chargeback) zgłoszone przez dostawcę (`ZdarzenieDoWyjasnienia`);
 * - druga wpłata: dostawca potwierdza płatność zamówienia, które sprzedawca oznaczył już ręcznie
 *   jako opłacone (klient zapłacił, zanim sesja została zamknięta, albo zamknięcie się nie udało).
 *
 * Każda sprawa: osobny wpis „płatność do sprawdzenia” (`oznaczDoWyjasnienia`, kolekcja
 * `sprawy-platnosci` — nowa sprawa nie usuwa starszej) i e-mail do sprzedawcy tylko przy nowej
 * sprawie (powtórka zdarzenia, także równoległa, nie wysyła drugiego). Dane do e-maila (numer
 * zamówienia) czytane są przed zapisem sprawy. Błąd odczytu albo zapisu sprawy rzuca — webhook
 * odpowiada wtedy 500 i dostawca ponawia.
 */
import type { Payload } from 'payload'

import { formatujCene } from '@/lib/sklep/waluta'
import { wyslijAlarmDoSprzedawcy } from '@/lib/zamowienie/poczta'
import type { IdDokumentu } from '@/lib/zamowienie/typy'
import { oznaczDoWyjasnienia } from './doWyjasnienia'
import type { DostawcaPlatnosci, ZdarzenieDoWyjasnienia } from './typy'

export type WynikSprawy = 'odnotowano' | 'powtorka' | 'nieznana-platnosc'

const TEMAT: Record<ZdarzenieDoWyjasnienia['powod'], string> = {
  zwrot: 'Zwrot płatności',
  'zwrot-nieudany': 'Nieudany zwrot płatności',
  spor: 'Spór o płatność (chargeback)',
}

const kwotaTekst = (kwota: number | null | undefined, waluta: string | null | undefined) =>
  `${kwota == null ? '—' : formatujCene(kwota)} (${waluta ?? '—'})`

/** Zamówienie sprawy: po transakcji z tym id płatności, awaryjnie po id zamówienia od dostawcy. */
async function zamowienieSprawy(
  payload: Payload,
  dostawca: DostawcaPlatnosci,
  zdarzenie: ZdarzenieDoWyjasnienia,
): Promise<IdDokumentu | null> {
  if (zdarzenie.idPlatnosci) {
    const { docs } = await payload.find({
      collection: 'transactions',
      where: {
        and: [
          { idPlatnosci: { equals: zdarzenie.idPlatnosci } },
          { dostawca: { equals: dostawca.id } },
        ],
      },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      select: { order: true },
    })
    const zamowienie = docs[0]?.order
    if (zamowienie != null) return typeof zamowienie === 'object' ? zamowienie.id : zamowienie
  }
  if (!zdarzenie.idZamowienia) return null
  const zamowienie = await payload.findByID({
    collection: 'orders',
    id: zdarzenie.idZamowienia,
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
    select: { platnosc: true },
  })
  // Tylko zamówienie opłacane u tego dostawcy — obce id nie przypnie sprawy do cudzego zamówienia.
  return zamowienie?.platnosc?.dostawca === dostawca.id ? zamowienie.id : null
}

async function numerZamowienia(payload: Payload, id: IdDokumentu): Promise<string> {
  const zamowienie = await payload.findByID({
    collection: 'orders',
    id,
    depth: 0,
    overrideAccess: true,
    select: { numer: true },
  })
  return zamowienie.numer ?? String(id)
}

export async function odnotujSprawePoPlatnosci(
  payload: Payload,
  dostawca: DostawcaPlatnosci,
  zdarzenie: ZdarzenieDoWyjasnienia,
): Promise<WynikSprawy> {
  const zamowienieId = await zamowienieSprawy(payload, dostawca, zdarzenie)
  if (zamowienieId == null) {
    payload.logger.warn({
      msg: `Webhook ${dostawca.id}: ${TEMAT[zdarzenie.powod].toLowerCase()} dla płatności spoza sklepu (zdarzenie ${zdarzenie.idZdarzenia}) — pominięte.`,
    })
    return 'nieznana-platnosc'
  }
  // Wszystko do e-maila PRZED zapisem sprawy: gdy odczyt rzuci po zapisie, ponowienie przez
  // dostawcę widzi „powtórkę” i e-mail nie wychodzi nigdy.
  const numer = await numerZamowienia(payload, zamowienieId)
  const nowa = await oznaczDoWyjasnienia(payload, zamowienieId, {
    powod: zdarzenie.powod,
    dostawca: dostawca.id,
    idPlatnosci: zdarzenie.idPlatnosci,
    kwotaGrosze: zdarzenie.kwotaGrosze,
    waluta: zdarzenie.waluta,
  })
  payload.logger.warn({
    msg: `Webhook ${dostawca.id}: ${TEMAT[zdarzenie.powod].toLowerCase()} — zamówienie ${String(zamowienieId)} — sprawa do sprawdzenia${nowa ? '' : ' (powtórka)'}.`,
  })
  if (!nowa) return 'powtorka'
  await wyslijAlarmDoSprzedawcy(payload, `${TEMAT[zdarzenie.powod]}: zamówienie ${numer}`, [
    `Operator płatności (${dostawca.id}) zgłosił sprawę dotyczącą zamówienia ${numer}.`,
    ...zdarzenie.szczegoly,
    '',
    `Kwota: ${kwotaTekst(zdarzenie.kwotaGrosze, zdarzenie.waluta)}`,
    `Id płatności: ${zdarzenie.idPlatnosci ?? '—'}`,
    '',
    'Stan zamówienia się nie zmienił. Sprawa jest w panelu w zamówieniu, w sekcji „Płatność do sprawdzenia”;',
    'po załatwieniu oznacz ją jako rozstrzygniętą.',
  ])
  return 'odnotowano'
}

/**
 * Dostawca potwierdził płatność zamówienia już opłaconego. Gdy wcześniej opłacił je sprzedawca
 * ręcznie, to prawdopodobnie druga wpłata — sprawa do sprawdzenia i e-mail. Gdy opłacił je ten sam webhook
 * (powtórka zdarzenia), nic nie robi. `true`, gdy odnotowano nową sprawę.
 */
export async function sprawdzDrugaWplate(
  payload: Payload,
  dostawca: DostawcaPlatnosci,
  zamowienieId: IdDokumentu,
  wplata: { idPlatnosci: string; kwotaGrosze: number | null; waluta: string | null },
): Promise<boolean> {
  const zamowienie = await payload.findByID({
    collection: 'orders',
    id: zamowienieId,
    depth: 0,
    overrideAccess: true,
    select: { numer: true, platnosc: true },
  })
  if (zamowienie.platnosc?.sposobPotwierdzenia !== 'recznie') return false
  const nowa = await oznaczDoWyjasnienia(payload, zamowienieId, {
    powod: 'druga-wplata',
    dostawca: dostawca.id,
    idPlatnosci: wplata.idPlatnosci,
    kwotaGrosze: wplata.kwotaGrosze,
    waluta: wplata.waluta,
  })
  if (!nowa) return false
  const numer = zamowienie.numer ?? String(zamowienieId)
  payload.logger.warn({
    msg: `Webhook ${dostawca.id}: płatność ${wplata.idPlatnosci} za zamówienie ${numer} opłacone wcześniej ręcznie — do sprawdzenia.`,
  })
  await wyslijAlarmDoSprzedawcy(payload, `Możliwa druga wpłata: zamówienie ${numer}`, [
    `Operator płatności (${dostawca.id}) potwierdził płatność za zamówienie ${numer},`,
    'które zostało wcześniej oznaczone w panelu jako opłacone ręcznie.',
    '',
    `Kwota: ${kwotaTekst(wplata.kwotaGrosze, wplata.waluta)}`,
    `Id płatności: ${wplata.idPlatnosci}`,
    '',
    'Jeśli klient zapłacił dwa razy (np. przelewem i kartą), zwróć jedną z wpłat w panelu operatora.',
  ])
  return true
}
