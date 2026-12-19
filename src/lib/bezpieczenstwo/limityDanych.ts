/**
 * Limity rozmiaru danych z publicznego API. Jedna wtyczka
 * konfiguracji, dokładana po wszystkich pozostałych, żeby objęła też kolekcje wtyczki ecommerce:
 *
 * - `MAKS_LIMIT_REST` — REST `find` zwraca najwyżej tyle dokumentów naraz. `?limit=0`,
 *   `?limit=100000` i `?pagination=false` od obcego zmuszałyby serwer do czytania całej tabeli
 *   i populacji relacji. Panel i witryna czytają przez Local API — ich to nie dotyczy;
 * - `MAKS_GLEBOKOSC` (w `payload.config.ts` jako `maxDepth`) — górna głębokość populacji relacji
 *   dla każdego zapytania (`?depth=10` łańcuchem relacji mnożyło zapytania do bazy);
 * - `MAKS_DLUGOSC_TEKSTU` — pola tekstowe kont i adresów bez własnego `maxLength` (imię i nazwisko,
 *   linie adresu): klient z kontem nie zapisze w nich megabajtów;
 * - `MAKS_ADRESOW_NA_KONTO` — klient nie założy nieograniczenie wielu adresów (administrator tak).
 */
import { APIError, type CollectionBeforeOperationHook, type Field, type Plugin } from 'payload'

import { checkRole } from '@/access/utilities'

export const MAKS_GLEBOKOSC = 2
/** Największa strona listy z REST. Panel pokazuje do 100 wierszy na stronę — to samo tutaj. */
export const MAKS_LIMIT_REST = 100
/** Imię i nazwisko, linie adresu, miasto: 200 znaków to kilka razy więcej, niż trzeba. */
export const MAKS_DLUGOSC_TEKSTU = 200
/** Typowy klient ma 1–3 adresy; 20 zostawia zapas, a zamyka drogę do zalewania bazy. */
export const MAKS_ADRESOW_NA_KONTO = 20

const KOLEKCJE_Z_LIMITEM_DLUGOSCI = new Set(['users', 'addresses'])

/**
 * Payload 3 przekazuje hookom `beforeOperation` jako „read” także `findVersions`
 * i `findVersionByID` (`operationToHookOperation` w `payload/dist/collections/operations/utilities/types.js`),
 * więc ten sam limit obejmuje `/api/<kolekcja>/versions` (test: `tests/int/bezpieczenstwo/wersje.int.spec.ts`).
 */
export const ograniczLimitRest: CollectionBeforeOperationHook = ({ args, operation, req }) => {
  if (operation !== 'read' || req.payloadAPI !== 'REST') return args
  // findByID też jest „read”, ale bez stronicowania — zostaje bez zmian.
  if (!('limit' in args) && !('pagination' in args)) return args
  const limit: unknown = args.limit
  const bezLimitu = args.pagination === false || limit === 0
  if (!bezLimitu && (typeof limit !== 'number' || limit <= MAKS_LIMIT_REST)) return args
  return { ...args, limit: MAKS_LIMIT_REST, pagination: true }
}

/** Dokłada `maxLength` polom tekstowym bez własnego limitu (także w wierszach, grupach i zakładkach). */
export function zLimitemDlugosci(pola: Field[]): Field[] {
  return pola.map((pole): Field => {
    if ((pole.type === 'text' || pole.type === 'textarea') && pole.maxLength === undefined) {
      return { ...pole, maxLength: MAKS_DLUGOSC_TEKSTU }
    }
    if (pole.type === 'tabs') {
      return { ...pole, tabs: pole.tabs.map((t) => ({ ...t, fields: zLimitemDlugosci(t.fields) })) }
    }
    if ('fields' in pole && Array.isArray(pole.fields)) {
      return { ...pole, fields: zLimitemDlugosci(pole.fields) } as Field
    }
    return pole
  })
}

export const ograniczLiczbeAdresow: CollectionBeforeOperationHook = async ({
  args,
  operation,
  req,
}) => {
  if (operation !== 'create' || !req.user || checkRole(['admin'], req.user)) return args
  const { totalDocs } = await req.payload.count({
    collection: 'addresses',
    where: { customer: { equals: req.user.id } },
    overrideAccess: true,
    req,
  })
  if (totalDocs >= MAKS_ADRESOW_NA_KONTO) {
    throw new APIError(
      `Na koncie może być najwyżej ${MAKS_ADRESOW_NA_KONTO} adresów. Usuń nieużywany adres i spróbuj ponownie.`,
      400,
      undefined,
      true,
    )
  }
  return args
}

export const limityDanych: Plugin = (config) => ({
  ...config,
  collections: (config.collections ?? []).map((kolekcja) => {
    const przedOperacja = [
      ...(kolekcja.hooks?.beforeOperation ?? []),
      ograniczLimitRest,
      ...(kolekcja.slug === 'addresses' ? [ograniczLiczbeAdresow] : []),
    ]
    return {
      ...kolekcja,
      fields: KOLEKCJE_Z_LIMITEM_DLUGOSCI.has(kolekcja.slug)
        ? zLimitemDlugosci(kolekcja.fields)
        : kolekcja.fields,
      hooks: { ...kolekcja.hooks, beforeOperation: przedOperacja },
    }
  }),
})
