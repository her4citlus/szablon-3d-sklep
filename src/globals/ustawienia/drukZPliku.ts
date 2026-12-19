import type { Tab } from 'payload'

import { MAKS_KATALOG_BAJTY, MAKS_PLIK_BAJTY, MAKS_SZTUK, megabajty } from '@/lib/drukZPliku/stale'

/**
 * Zakładka „Druk z pliku” w Ustawieniach sklepu. Domyślnie wyłączone: strona `/druk-z-pliku`
 * pokazuje wtedy dotychczasową informację „napisz e-mail”, a endpoint formularza zwraca 404.
 */
export const zakladkaDrukZPliku: Tab = {
  label: 'Druk z pliku',
  fields: [
    {
      name: 'drukZPliku',
      label: 'Druk z pliku klienta',
      type: 'group',
      admin: {
        description: `Klient wgrywa plik STL lub 3MF (do ${megabajty(MAKS_PLIK_BAJTY)}), wybiera kolor i liczbę sztuk (do ${MAKS_SZTUK}). Zapytanie trafia do menu Sprzedaż → Zapytania o druk, a Ty dostajesz e-mail na adres kontaktowy sklepu. Cenę odsyłasz e-mailem przyciskiem w zapytaniu.`,
      },
      fields: [
        {
          name: 'przyjmuje',
          label: 'Przyjmuję zapytania o druk z pliku',
          type: 'checkbox',
          defaultValue: false,
          admin: {
            description:
            `Formularz działa tylko wtedy, gdy włączone jest też „Treści sklepu → Przyjmuję druk z pliku klienta”. Wyłączone: na stronie zostaje informacja, żeby wysłać plik e-mailem. Pliki i dane zapytań znikają same: zamknięte i odrzucone po 30 dniach, bez odpowiedzi po 90 dniach. Gdy pliki zajmą ${MAKS_KATALOG_BAJTY / 1024 ** 3} GB, formularz przestaje przyjmować nowe, a Ty dostajesz e-mail.`,
          },
        },
      ],
    },
  ],
}
