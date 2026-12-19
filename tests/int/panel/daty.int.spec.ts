// @vitest-environment node
/**
 * Daty w panelu po polsku (wcześniej: „gru 17, 2026 10:35 PM”, „12/17/2026”): każde pole
 * daty we wszystkich kolekcjach i globalach — także w grupach, zakładkach, tablicach i kolekcjach
 * wtyczek — dostaje jeden wspólny format: dzień przed miesiącem, zegar 24-godzinny, tydzień od
 * poniedziałku (`src/panel/daty.ts`).
 */
import type { Field } from 'payload'
import { describe, expect, it } from 'vitest'

import config from '@/payload.config'
import { FORMAT_DATY, FORMAT_DATY_Z_GODZINA, FORMAT_GODZINY, datyPoPolsku } from '@/panel/daty'

type PoleDaty = Extract<Field, { type: 'date' }>

function polaDat(pola: readonly Field[], sciezka = ''): { sciezka: string; pole: PoleDaty }[] {
  return pola.flatMap((pole) => {
    // Pola bez nazwy (wiersz, zakładki bez nazwy) nie dokładają członu ścieżki.
    const dalej = 'name' in pole && pole.name ? `${sciezka}${pole.name}.` : sciezka
    if (pole.type === 'date') return [{ sciezka: `${sciezka}${pole.name}`, pole }]
    if (pole.type === 'tabs') {
      return pole.tabs.flatMap((z) =>
        polaDat(z.fields, 'name' in z && z.name ? `${dalej}${z.name}.` : dalej),
      )
    }
    if (pole.type === 'blocks') return pole.blocks.flatMap((b) => polaDat(b.fields, dalej))
    // Pola w ukrytej grupie (np. sesje logowania) panel też nie pokazuje.
    const admin = pole.admin as { hidden?: boolean; disabled?: boolean } | undefined
    const ukryta =
      ('hidden' in pole && pole.hidden === true) ||
      admin?.hidden === true ||
      admin?.disabled === true
    if ('fields' in pole && Array.isArray(pole.fields) && !ukryta) {
      return polaDat(pole.fields, dalej)
    }
    return []
  })
}

describe('daty w panelu', () => {
  it('format zależy od rodzaju wyboru: dzień i godzina, sam dzień, sama godzina', async () => {
    const wynik = await datyPoPolsku({
      collections: [
        {
          slug: 'proba',
          fields: [
            { name: 'a', type: 'date', admin: { date: { pickerAppearance: 'dayAndTime' } } },
            { name: 'b', type: 'date' },
            {
              type: 'tabs',
              tabs: [
                {
                  label: 'X',
                  fields: [
                    {
                      name: 'g',
                      type: 'group',
                      fields: [
                        {
                          name: 'c',
                          type: 'date',
                          admin: { date: { pickerAppearance: 'dayOnly' } },
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              name: 'lista',
              type: 'array',
              fields: [
                { name: 'd', type: 'date', admin: { date: { pickerAppearance: 'timeOnly' } } },
              ],
            },
          ],
        },
      ],
    } as never)
    const pola = polaDat(wynik.collections![0]!.fields)
    const po = Object.fromEntries(pola.map(({ sciezka, pole }) => [sciezka, pole.admin?.date]))
    expect(po.a).toMatchObject({ displayFormat: FORMAT_DATY_Z_GODZINA, timeFormat: FORMAT_GODZINY })
    expect(po.b).toMatchObject({ displayFormat: FORMAT_DATY })
    expect(po['g.c']).toMatchObject({ displayFormat: FORMAT_DATY, pickerAppearance: 'dayOnly' })
    expect(po['lista.d']).toMatchObject({ displayFormat: FORMAT_GODZINY })
    for (const data of Object.values(po)) {
      expect(data?.overrides).toMatchObject({ calendarStartDay: 1 })
    }
  })

  it('wzory: 17 gru 2026, 22:35 i 17.12.2026', () => {
    expect(FORMAT_DATY_Z_GODZINA).toBe('d MMM yyyy, HH:mm')
    expect(FORMAT_DATY).toBe('dd.MM.yyyy')
    expect(FORMAT_GODZINY).toBe('HH:mm')
  })

  it('każde pole daty w konfiguracji sklepu ma polski format (kolekcje, wtyczki, Ustawienia)', async () => {
    const gotowa = await config
    // Daty utworzenia i zmiany Payload dokłada po wtyczkach; pokazuje je w formacie z konfiguracji.
    expect(gotowa.admin.dateFormat).toBe(FORMAT_DATY_Z_GODZINA)
    const znaczniki = new Set(['createdAt', 'updatedAt'])
    const wszystkie = [
      ...gotowa.collections.flatMap((k) =>
        polaDat(k.fields).map((p) => ({ ...p, sciezka: `${k.slug}.${p.sciezka}` })),
      ),
      ...gotowa.globals.flatMap((g) =>
        polaDat(g.fields).map((p) => ({ ...p, sciezka: `${g.slug}.${p.sciezka}` })),
      ),
    ]
    // Pola ukryte, które Payload dokłada sam (np. wygaśnięcie resetu hasła), panel nie pokazuje.
    const ukryte = (p: PoleDaty) =>
      p.hidden === true || p.admin?.hidden === true || p.admin?.disabled === true
    const pola = wszystkie.filter(
      (p) => !znaczniki.has(p.sciezka.split('.').at(-1)!) && !ukryte(p.pole),
    )
    const sciezki = pola.map((p) => p.sciezka)
    // Pola z usterki i kolekcja wtyczki (koszyki), żeby test nie przeszedł na pustej liście.
    expect(sciezki).toEqual(
      expect.arrayContaining([
        'zapytania-o-druk.stanZmienionyO',
        'zapytania-o-druk.zgodaO',
        'kody-rabatowe.waznyDo',
        'carts.purchasedAt',
      ]),
    )
    for (const { sciezka, pole } of pola) {
      const data = pole.admin?.date
      const wyglad = data?.pickerAppearance ?? 'default'
      const oczekiwany =
        wyglad === 'dayAndTime'
          ? FORMAT_DATY_Z_GODZINA
          : wyglad === 'timeOnly'
            ? FORMAT_GODZINY
            : wyglad === 'monthOnly'
              ? expect.any(String)
              : FORMAT_DATY
      expect(data?.displayFormat, sciezka).toEqual(oczekiwany)
      expect(data?.displayFormat ?? '', sciezka).not.toMatch(/a$|h:mm|MM\/dd/)
      expect(data?.overrides?.calendarStartDay, sciezka).toBe(1)
      if (wyglad === 'dayAndTime' || wyglad === 'timeOnly') {
        expect((data as { timeFormat?: string }).timeFormat, sciezka).toBe(FORMAT_GODZINY)
        expect(data?.overrides?.timeCaption, sciezka).toBe('Godzina')
      }
    }
  })
})
