import type { Block, Field, Plugin } from 'payload'

/**
 * Jeden polski format dat w panelu dla KAŻDEGO pola daty — także w kolekcjach wtyczek (koszyki)
 * i w polach dodanych później. Bez tego Payload pokazywał w polach formaty amerykańskie
 * („gru 17, 2026 10:35 PM”, „12/17/2026”), a w kalendarzu zegar 12-godzinny.
 *
 * Format wyświetlania i wpisywania zależy od rodzaju wyboru (`pickerAppearance`), który zostaje
 * przy polu. Wspólne: dzień przed miesiącem, zegar 24-godzinny, tydzień od poniedziałku.
 * Komórki dat na listach biorą ten sam `displayFormat`, a daty bez formatu przy polu (np. „Data
 * utworzenia”) — `admin.dateFormat` z `payload.config.ts`, równy `FORMAT_DATY_Z_GODZINA`.
 */
export const FORMAT_DATY_Z_GODZINA = 'd MMM yyyy, HH:mm'
export const FORMAT_DATY = 'dd.MM.yyyy'
export const FORMAT_GODZINY = 'HH:mm'
const FORMAT_MIESIACA = 'LLLL yyyy'
const PONIEDZIALEK = 1
/** Nagłówek kolumny godzin w kalendarzu; bez tego react-datepicker pisze „Time”. */
const PODPIS_GODZIN = 'Godzina'

type PoleDaty = Extract<Field, { type: 'date' }>
type UstawieniaDaty = NonNullable<NonNullable<PoleDaty['admin']>['date']>
type Wyglad = NonNullable<UstawieniaDaty['pickerAppearance']>

const FORMATY: Record<Wyglad, string> = {
  dayAndTime: FORMAT_DATY_Z_GODZINA,
  dayOnly: FORMAT_DATY,
  default: FORMAT_DATY,
  monthOnly: FORMAT_MIESIACA,
  timeOnly: FORMAT_GODZINY,
}

function poPolsku(pole: PoleDaty): PoleDaty {
  const data: UstawieniaDaty = pole.admin?.date ?? {}
  const wyglad: Wyglad = data.pickerAppearance ?? 'default'
  const zGodzina = wyglad === 'dayAndTime' || wyglad === 'timeOnly'
  return {
    ...pole,
    admin: {
      ...pole.admin,
      date: {
        ...data,
        displayFormat: FORMATY[wyglad],
        ...(zGodzina ? { timeFormat: FORMAT_GODZINY } : {}),
        overrides: {
          ...data.overrides,
          calendarStartDay: PONIEDZIALEK,
          ...(zGodzina ? { timeCaption: PODPIS_GODZIN } : {}),
        },
      } as UstawieniaDaty,
    },
  }
}

/** Pola z polskim formatem dat; idzie po grupach, wierszach, zakładkach, tablicach i blokach. */
export function polaZPolskimiDatami(pola: readonly Field[]): Field[] {
  return pola.map((pole): Field => {
    if (pole.type === 'date') return poPolsku(pole)
    if (pole.type === 'tabs') {
      return {
        ...pole,
        tabs: pole.tabs.map((zakladka) => ({
          ...zakladka,
          fields: polaZPolskimiDatami(zakladka.fields),
        })),
      }
    }
    if (pole.type === 'blocks') {
      return {
        ...pole,
        blocks: pole.blocks.map((blok): Block => ({
          ...blok,
          fields: polaZPolskimiDatami(blok.fields),
        })),
      }
    }
    if ('fields' in pole && Array.isArray(pole.fields)) {
      return { ...pole, fields: polaZPolskimiDatami(pole.fields) } as Field
    }
    return pole
  })
}

/** Wtyczka na końcowej konfiguracji (`payload.config.ts`, po pozostałych wtyczkach). */
export const datyPoPolsku: Plugin = (config) => ({
  ...config,
  collections: (config.collections ?? []).map((kolekcja) => ({
    ...kolekcja,
    fields: polaZPolskimiDatami(kolekcja.fields),
  })),
  globals: (config.globals ?? []).map((global) => ({
    ...global,
    fields: polaZPolskimiDatami(global.fields),
  })),
})
