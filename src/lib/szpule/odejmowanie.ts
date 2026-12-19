/**
 * Odejmowanie filamentu ze stanu szpul, gdy zamówienie przechodzi w „W druku”
 * (wywołuje je `skutkiZmianyStanu`, wspólne dla przycisków panelu i zapisu przez hook).
 *
 * - Gramy: waga gotowego produktu × sztuki — ta sama funkcja wag co szacunek na pulpicie
 *   (`wagiProduktow` z `src/panel/pulpit/dane.ts`).
 * - Liczą się tylko kolory z wpisanym stanem. Zamówienie bez takich kolorów zostaje nietknięte
 *   (sklep, który nie liczy filamentu, działa jak dotąd).
 * - Raz na zamówienie: jedno `UPDATE orders … WHERE zuzycieFilamentu_odjetoO IS NULL RETURNING`
 *   (jak `warunkowaZmianaStatusu`). Kto nie dostał wiersza, niczego nie odejmuje — także przy
 *   drugim „W druku” po przywróceniu anulowanego zamówienia.
 * - Stan koloru zmienia jedno `UPDATE … SET zostalo = max(0, zostalo - g)`, więc dwa zamówienia
 *   naraz nie gubią sobie odejmowania i stan nie schodzi poniżej zera.
 * - Potem zwykły zapis koloru (bez zmian danych): hook ustawia „chwilowo brak” i odświeża cache
 *   witryny (`hookiOdswiezania` kolekcji opcji).
 * - Anulowanie po druku niczego nie oddaje (wydruk już zużył filament).
 * - Błąd jest logowany i nie cofa zmiany stanu zamówienia.
 */
import { and, eq, isNotNull, isNull, sql } from '@payloadcms/db-sqlite/drizzle'
import type { SQLiteAdapter } from '@payloadcms/db-sqlite'
import type { Payload } from 'payload'

import { KONTEKST_SZPULE } from '@/collections/Warianty/szpule'
import { opcjeWariantu, type SlownikOpcji } from '@/lib/sklep/mapowanie'
import type { Order } from '@/payload-types'
import { wagiProduktow } from '@/panel/pulpit/dane'
import { czyLiczony, gramyNaKolory } from './logika'

function tabela(payload: Payload, nazwa: string, kolumny: string[]) {
  const adapter = payload.db as unknown as SQLiteAdapter
  const t = adapter.tables[nazwa]
  if (!t) throw new Error(`Brak tabeli ${nazwa} w adapterze bazy`)
  const brak = kolumny.filter((k) => !(k in t))
  if (brak.length > 0) throw new Error(`Brak kolumn w tabeli ${nazwa}: ${brak.join(', ')}`)
  return { drizzle: adapter.drizzle, t }
}

/** Zajmuje zamówienie do odejmowania; false, gdy filament był już odjęty. */
async function zajmijZamowienie(payload: Payload, id: number): Promise<boolean> {
  const { drizzle, t } = tabela(payload, 'orders', ['zuzycieFilamentu_odjetoO'])
  const zajete = await drizzle
    .update(t)
    .set({ zuzycieFilamentu_odjetoO: new Date().toISOString() })
    .where(and(eq(t.id, id), isNull(t.zuzycieFilamentu_odjetoO)))
    .returning({ id: t.id })
  return zajete.length === 1
}

async function zapiszSzczegoly(payload: Payload, id: number, opis: string): Promise<void> {
  const { drizzle, t } = tabela(payload, 'orders', ['zuzycieFilamentu_szczegoly'])
  await drizzle.update(t).set({ zuzycieFilamentu_szczegoly: opis }).where(eq(t.id, id))
}

/** Odejmuje atomowo; null, gdy kolor nie ma (już) wpisanego stanu. */
async function odejmijOdKoloru(
  payload: Payload,
  kolorId: number,
  gramy: number,
): Promise<number | null> {
  const { drizzle, t } = tabela(payload, 'variant_options', ['zostaloG'])
  const wynik = await drizzle
    .update(t)
    .set({ zostaloG: sql`max(0, ${t.zostaloG} - ${gramy})` })
    .where(and(eq(t.id, kolorId), isNotNull(t.zostaloG)))
    .returning({ zostaloG: t.zostaloG })
  const zostalo = (wynik[0] as { zostaloG?: unknown } | undefined)?.zostaloG
  return typeof zostalo === 'number' ? zostalo : null
}

/**
 * id wariantu → id opcji koloru, tylko dla kolorów z wpisanym stanem. Odczyt administratora:
 * pola stanu szpul są niewidoczne bez uprawnień, więc słownik witryny (`zapytajSlownikOpcji`) ich nie ma.
 */
async function liczoneKoloryWariantow(
  payload: Payload,
  zamowienie: Order,
): Promise<Map<number, number>> {
  const idWariantow = (zamowienie.items ?? [])
    .map((p) => (typeof p.variant === 'object' ? p.variant?.id : p.variant))
    .filter((id): id is number => typeof id === 'number')
  const mapa = new Map<number, number>()
  if (idWariantow.length === 0) return mapa
  const zAdmina = { depth: 0, limit: 0, pagination: false, overrideAccess: true } as const
  const [warianty, opcje, typy] = await Promise.all([
    payload.find({ collection: 'variants', where: { id: { in: idWariantow } }, ...zAdmina }),
    payload.find({ collection: 'variantOptions', ...zAdmina }),
    payload.find({ collection: 'variantTypes', ...zAdmina }),
  ])
  const slownik: SlownikOpcji = {
    opcje: new Map(opcje.docs.map((o) => [o.id, o])),
    typy: new Map(typy.docs.map((t) => [t.id, t.name])),
  }
  for (const wariant of warianty.docs) {
    const { kolor } = opcjeWariantu(wariant, slownik)
    if (kolor && czyLiczony(kolor.zostaloG)) mapa.set(wariant.id, kolor.id)
  }
  return mapa
}

/** Odejmuje filament za pozycje zamówienia; nigdy nie rzuca (błąd → log). */
export async function odejmijFilamentZamowienia(
  payload: Payload,
  zamowienie: Order,
): Promise<void> {
  try {
    const [wagi, kolory] = await Promise.all([
      wagiProduktow(payload, [zamowienie]),
      liczoneKoloryWariantow(payload, zamowienie),
    ])
    const naKolory = gramyNaKolory(zamowienie.items ?? [], wagi, kolory)
    if (naKolory.size === 0) return
    if (!(await zajmijZamowienie(payload, zamowienie.id))) return

    const opisy: string[] = []
    for (const [kolorId, gramy] of naKolory) {
      const zostalo = await odejmijOdKoloru(payload, kolorId, gramy)
      if (zostalo == null) continue
      const kolor = await payload.update({
        collection: 'variantOptions',
        id: kolorId,
        data: {},
        depth: 0,
        overrideAccess: true,
        context: { [KONTEKST_SZPULE]: true },
      })
      opisy.push(`${kolor.label}: −${Math.round(gramy)} g (zostało ${Math.round(zostalo)} g)`)
    }
    await zapiszSzczegoly(payload, zamowienie.id, opisy.join('; '))
  } catch (blad) {
    payload.logger.error({
      err: blad,
      msg: `Zamówienie ${zamowienie.numer ?? zamowienie.id}: nie udało się odjąć filamentu ze stanu szpul.`,
    })
  }
}
