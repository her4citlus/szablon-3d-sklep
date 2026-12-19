import type { Field } from 'payload'

import { komponentyKwoty, walidujGrosze } from '@/panel/kwota/pole'

/**
 * Cena z wtyczki `@payloadcms/plugin-ecommerce` (`priceInPLN` w grupie z przełącznikiem
 * `priceInPLNEnabled`) po polsku i w złotych:
 * - pole `PriceInput` wtyczki gubiło przecinek („49,50” → 4950,00 zł), więc zamiast niego jest
 *   wspólne pole kwoty panelu (`@/panel/kwota/PoleKwoty`): złote w formularzu, grosze w bazie;
 * - przełącznik „Włącz cenę w PLN” jest ukryty i zawsze włączony — sklep ma jedną walutę, a bez
 *   zaznaczenia pole ceny w ogóle się nie pokazywało (przełącznik steruje tylko widokiem pola);
 * - walidacja serwera: bez ceny ujemnej i ułamka grosza, także przy zapisie przez API.
 */
export function cenaWZlotych(opcje: { opis: string; tylkoOdczyt?: boolean }) {
  const przerob = (pole: Field): Field => {
    if ('name' in pole && pole.name === 'priceInPLNEnabled') {
      // Bez `defaultValue`: domyślna wartość trafiłaby do schematu bazy (zmiana tabeli). Wartość
      // ustawia hook przy każdym zapisie.
      return {
        ...pole,
        admin: { ...pole.admin, hidden: true },
        hooks: { ...('hooks' in pole ? pole.hooks : {}), beforeChange: [() => true] },
      } as Field
    }
    if ('name' in pole && pole.name === 'priceInPLN') {
      return {
        ...pole,
        label: 'Cena brutto',
        validate: walidujGrosze,
        admin: {
          ...pole.admin,
          condition: undefined,
          description: opcje.opis,
          readOnly: opcje.tylkoOdczyt ?? false,
          components: komponentyKwoty(),
        },
      } as Field
    }
    // Grupa wtyczki ma angielski opis („Prices for this product…”); cena ma własny opis.
    if (pole.type === 'group' && !('name' in pole && pole.name)) {
      return {
        ...pole,
        admin: { ...pole.admin, description: undefined },
        fields: pole.fields.map(przerob),
      }
    }
    if (pole.type === 'row' || pole.type === 'collapsible') {
      return { ...pole, fields: pole.fields.map(przerob) }
    }
    return pole
  }
  return przerob
}
