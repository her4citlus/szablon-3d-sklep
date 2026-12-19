/**
 * Obrona serwera dla pól kwoty w groszach (te z `validate: walidujGrosze`): przed operacją zapisu
 * sprawdza SUROWE dane, zanim Payload zamieni tekst w polu liczbowym przez `parseFloat`
 * („1 234,50” → 1 grosz, „12,345” → 12 groszy — bez śladu błędu). Kwota musi przyjść jako liczba;
 * tekst, w tym znacznik błędnej kwoty z pola panelu (`ZNACZNIK_BLEDNEJ_KWOTY`), kończy zapis
 * błędem walidacji przy tym polu. Resztę (całe grosze, ≥ 0, górny limit) sprawdza `walidujGrosze`.
 */
import {
  ValidationError,
  type Block,
  type BlocksField,
  type CollectionBeforeOperationHook,
  type Field,
  type GlobalBeforeOperationHook,
  type Plugin,
} from 'payload'

import { tekstZamiastKwoty, walidujGrosze } from './kwota'

type BladPola = { path: string; message: string }

const OPERACJE_ZAPISU = new Set(['create', 'update', 'updateByID'])

const czyPoleKwoty = (pole: Field): boolean =>
  pole.type === 'number' && 'validate' in pole && pole.validate === walidujGrosze

/**
 * Bloki pola `blocks`: z `blocks` i z `blockReferences` podanych jako obiekt. Referencja samym
 * slugiem wskazuje blok z `config.blocks` i tu jest pomijana — sklep nie ma takich bloków. Gdyby blok
 * z polem kwoty trafił do `config.blocks`, trzeba go tu dołożyć, inaczej obrona go nie zobaczy.
 */
const blokiPola = (pole: BlocksField): readonly Block[] => [
  ...(pole.blocks ?? []),
  ...(pole.blockReferences ?? []).filter((blok): blok is Block => typeof blok === 'object'),
]

function bledyWBlokach(pole: BlocksField, wartosc: unknown, sciezka: string): BladPola[] {
  if (!Array.isArray(wartosc)) return []
  const bloki = blokiPola(pole)
  return wartosc.flatMap((wiersz: unknown, i) => {
    if (!wiersz || typeof wiersz !== 'object') return []
    const typ = (wiersz as { blockType?: unknown }).blockType
    const blok = bloki.find((b) => b.slug === typ)
    return blok ? bledyKwotWDanych(blok.fields, wiersz, `${sciezka}.${i}.`) : []
  })
}

/** Zbiera błędy pól kwoty z danych zapisu; idzie po grupach, wierszach, zakładkach, tablicach i blokach. */
export function bledyKwotWDanych(pola: readonly Field[], dane: unknown, prefiks = ''): BladPola[] {
  if (!dane || typeof dane !== 'object' || Array.isArray(dane)) return []
  const rekord = dane as Record<string, unknown>
  return pola.flatMap((pole): BladPola[] => {
    if (pole.type === 'tabs') {
      return pole.tabs.flatMap((zakladka) =>
        'name' in zakladka && zakladka.name
          ? bledyKwotWDanych(zakladka.fields, rekord[zakladka.name], `${prefiks}${zakladka.name}.`)
          : bledyKwotWDanych(zakladka.fields, rekord, prefiks),
      )
    }
    if (!('name' in pole) || !pole.name) {
      return 'fields' in pole ? bledyKwotWDanych(pole.fields, rekord, prefiks) : []
    }
    const wartosc = rekord[pole.name]
    const sciezka = `${prefiks}${pole.name}`
    if (pole.type === 'group') return bledyKwotWDanych(pole.fields, wartosc, `${sciezka}.`)
    if (pole.type === 'array') {
      return Array.isArray(wartosc)
        ? wartosc.flatMap((wiersz, i) => bledyKwotWDanych(pole.fields, wiersz, `${sciezka}.${i}.`))
        : []
    }
    if (pole.type === 'blocks') return bledyWBlokach(pole, wartosc, sciezka)
    if (!czyPoleKwoty(pole)) return []
    const blad = tekstZamiastKwoty(wartosc)
    return blad ? [{ path: sciezka, message: blad }] : []
  })
}

/** `beforeOperation` kolekcji z polami kwoty: tekst zamiast liczby groszy kończy zapis błędem pola. */
export const odrzucKwotyTekstem: CollectionBeforeOperationHook = ({
  args,
  collection,
  operation,
  req,
}) => {
  if (!OPERACJE_ZAPISU.has(operation)) return args
  const bledy = bledyKwotWDanych(collection.fields, (args as { data?: unknown }).data)
  if (bledy.length > 0) {
    throw new ValidationError({ collection: collection.slug, errors: bledy, req })
  }
  return args
}

/**
 * Odpowiednik dla globalu (Ustawienia). `beforeOperation` globalu działa przed zamianą typów pól
 * (`beforeValidate` pól), tak jak w kolekcji; `beforeValidate` i `beforeChange` globalu widzą już
 * liczbę po `parseFloat`, więc nie nadają się do tej obrony.
 */
export const odrzucKwotyTekstemWGlobalu: GlobalBeforeOperationHook = ({
  args,
  global,
  operation,
  req,
}) => {
  if (operation !== 'update') return args
  const bledy = bledyKwotWDanych(global.fields, (args as { data?: unknown }).data)
  if (bledy.length > 0) {
    throw new ValidationError({ global: global.slug, errors: bledy, req })
  }
  return args
}

/** Czy w polach (także w grupach, wierszach, zakładkach, tablicach i blokach) jest pole kwoty. */
export function maPoleKwoty(pola: readonly Field[]): boolean {
  return pola.some((pole) => {
    if (pole.type === 'tabs') return pole.tabs.some((zakladka) => maPoleKwoty(zakladka.fields))
    if (pole.type === 'blocks') return blokiPola(pole).some((blok) => maPoleKwoty(blok.fields))
    if ('fields' in pole && Array.isArray(pole.fields)) return maPoleKwoty(pole.fields)
    return czyPoleKwoty(pole)
  })
}

/**
 * Jedno miejsce, które podpina obronę do każdej kolekcji i globalu z polem `walidujGrosze` — także
 * kolekcji wtyczki ecommerce i tych dodanych później. Działa na końcowej konfiguracji
 * (`payload.config.ts`, po pozostałych wtyczkach); hooka nie dokłada drugi raz.
 */
export const kwotyTylkoLiczba: Plugin = (config) => ({
  ...config,
  collections: (config.collections ?? []).map((kolekcja) => {
    const przed = kolekcja.hooks?.beforeOperation ?? []
    if (!maPoleKwoty(kolekcja.fields) || przed.includes(odrzucKwotyTekstem)) return kolekcja
    return {
      ...kolekcja,
      hooks: { ...kolekcja.hooks, beforeOperation: [...przed, odrzucKwotyTekstem] },
    }
  }),
  globals: (config.globals ?? []).map((global) => {
    const przed = global.hooks?.beforeOperation ?? []
    if (!maPoleKwoty(global.fields) || przed.includes(odrzucKwotyTekstemWGlobalu)) return global
    return {
      ...global,
      hooks: { ...global.hooks, beforeOperation: [...przed, odrzucKwotyTekstemWGlobalu] },
    }
  }),
})
