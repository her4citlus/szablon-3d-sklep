import type { Field } from 'payload'

/**
 * Druk na zamówienie: sklep nie prowadzi stanów magazynowych — żadna ścieżka zakupu nie czyta
 * ani nie zmniejsza pola `inventory` wtyczki (`walidacjaProduktu` też go nie sprawdza). Pole
 * zostaje w bazie i w API (wtyczka i jej typy go wymagają), ale panel go nie pokazuje: liczba
 * wpisana przez sprzedawcę sugerowałaby limit, którego sklep nie pilnuje. Domyślnie puste
 * zamiast 0 — wtyczka domyślnie wpisuje 0 (payloadcms/payload#19616).
 */
export function bezLimituMagazynu(pole: Field): Field {
  if (!('name' in pole) || pole.name !== 'inventory' || pole.type !== 'number') return pole
  return {
    ...pole,
    defaultValue: undefined,
    label: 'Stan magazynowy',
    admin: {
      ...pole.admin,
      hidden: true,
      disableListColumn: true,
      disableListFilter: true,
    },
  }
}
