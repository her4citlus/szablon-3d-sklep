/**
 * Porządki zapytań o druk z pliku (krok w `src/lib/porzadki.ts`): dane klienta i plik modelu nie
 * leżą dłużej, niż trzeba do wyceny.
 * - zamknięte i odrzucone — po `DNI_PRZECHOWANIA_ZAMKNIETYCH` dniach od zmiany stanu;
 * - nowe (bez odpowiedzi) i wycenione bez dalszego ruchu — po `DNI_PRZECHOWANIA_BEZ_ODPOWIEDZI` dniach.
 * Usunięcie dokumentu usuwa plik z dysku (hook `afterDelete` kolekcji).
 * - pliki bez zapytania w bazie (przerwany zapis, nieudane usunięcie, odtworzona starsza kopia bazy)
 *   — po `MIN_WIEK_OSIEROCONEGO_PLIKU_MS` od zapisu (`usunOsieroconePliki`).
 */
import type { Payload, Where } from 'payload'

import { KATALOG_PLIKOW, plikiWKatalogu, usunPlik } from './plik'
import {
  DNI_PRZECHOWANIA_BEZ_ODPOWIEDZI,
  DNI_PRZECHOWANIA_ZAMKNIETYCH,
  MIN_WIEK_OSIEROCONEGO_PLIKU_MS,
  type StanZapytania,
} from './stale'

const DZIEN_MS = 24 * 60 * 60 * 1000

/** Stan z listy i ostatnia zmiana stanu przed granicą (starsze dokumenty bez daty: po `updatedAt`). */
function warunekStarych(stany: StanZapytania[], dni: number, teraz: number): Where {
  const granica = new Date(teraz - dni * DZIEN_MS).toISOString()
  return {
    and: [
      { stan: { in: stany } },
      {
        or: [
          { stanZmienionyO: { less_than: granica } },
          { and: [{ stanZmienionyO: { exists: false } }, { updatedAt: { less_than: granica } }] },
        ],
      },
    ],
  }
}

export async function usunStareZapytaniaODruk(
  payload: Payload,
  teraz = Date.now(),
): Promise<number> {
  const wynik = await payload.delete({
    collection: 'zapytania-o-druk',
    where: {
      or: [
        warunekStarych(['zamkniete', 'odrzucone'], DNI_PRZECHOWANIA_ZAMKNIETYCH, teraz),
        warunekStarych(['nowe', 'wycenione'], DNI_PRZECHOWANIA_BEZ_ODPOWIEDZI, teraz),
      ],
    },
    overrideAccess: true,
    depth: 0,
  })
  if (wynik.errors.length > 0) {
    payload.logger.error({
      msg: `Porządki: ${wynik.errors.length} zapytań o druk nie udało się usunąć.`,
    })
  }
  return wynik.docs.length
}

/** Usuwa z katalogu pliki modeli, do których nie prowadzi żadne zapytanie. Zwraca liczbę usuniętych. */
export async function usunOsieroconePliki(
  payload: Payload,
  teraz = Date.now(),
  katalog = KATALOG_PLIKOW,
): Promise<number> {
  const granica = teraz - MIN_WIEK_OSIEROCONEGO_PLIKU_MS
  const stare = (await plikiWKatalogu(katalog)).filter((p) => p.zmienionoMs < granica)
  if (stare.length === 0) return 0
  const { docs } = await payload.find({
    collection: 'zapytania-o-druk',
    where: { 'plik.naDysku': { in: stare.map((p) => p.nazwa) } },
    pagination: false,
    depth: 0,
    overrideAccess: true,
    select: { plik: true },
  })
  const uzywane = new Set(docs.map((d) => d.plik?.naDysku).filter(Boolean))
  let usuniete = 0
  for (const plik of stare) {
    if (uzywane.has(plik.nazwa)) continue
    if (await usunPlik(plik.nazwa, katalog)) usuniete++
  }
  if (usuniete > 0) {
    payload.logger.info({ msg: `Porządki: usunięto ${usuniete} plików modeli bez zapytania.` })
  }
  return usuniete
}
