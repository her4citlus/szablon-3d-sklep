/**
 * Zakładka „Treści sklepu” w Ustawieniach sklepu: stałe fragmenty stron, które sprzedawca
 * zmienia bez edycji kodu. Odczyt i wartości domyślne: `@/lib/sklep/tresci`. Regulamin i polityka
 * prywatności zostają wzorem w kodzie — tu są tylko przełączniki i krótkie teksty.
 */
import type { Tab } from 'payload'

import {
  DOMYSLNE_HASLO,
  DOMYSLNY_WSTEP_JAK_TO_DZIALA,
  MAKS_DRUK_DZIENNIE,
  MAKS_HASLO,
  MAKS_O_PRACOWNI,
  MAKS_PODTYTUL,
  MAKS_WSTEP,
  walidujDrukDziennie,
  walidujKrotkiTekst,
} from '@/lib/sklep/tresci'

export const zakladkaTresci: Tab = {
  label: 'Treści sklepu',
  description:
    'Zdania, które widzi klient na stronie głównej, w menu i w dokumentach sklepu. Puste pole = tekst wzorcowy (podany pod polem).',
  fields: [
    {
      name: 'tresci',
      type: 'group',
      label: false,
      fields: [
        {
          name: 'drukZPliku',
          label: 'Przyjmuję druk z pliku klienta',
          type: 'checkbox',
          defaultValue: true,
          admin: {
            description:
              'Wyłączone: znika sekcja „Drukujemy też z Twojego pliku” na stronie głównej, pozycja w menu i stopce oraz zdania o wydrukach z pliku w regulaminie, zwrotach i polityce prywatności.',
          },
        },
        {
          name: 'wysylkaDo',
          label: 'Wysyłam do',
          type: 'select',
          required: true,
          defaultValue: 'polska',
          options: [
            { label: 'Tylko Polska', value: 'polska' },
            { label: 'Polska i Unia Europejska', value: 'polska-ue' },
          ],
          admin: {
            description:
              'Zmienia zdanie o obszarze wysyłki w regulaminie. Formularz zamówienia przyjmuje tylko adresy w Polsce — wysyłkę za granicę ustalasz z klientem w wiadomości.',
          },
        },
        {
          name: 'drukDziennie',
          label: 'Ile rzeczy drukujesz dziennie',
          type: 'number',
          min: 1,
          max: MAKS_DRUK_DZIENNIE,
          validate: walidujDrukDziennie,
          admin: {
            step: 1,
            description:
              'Wpisz, a sklep sam policzy dzień wysyłki z kolejki opłaconych zamówień, np. „Zamów dziś, wyślemy około czwartku 18 grudnia” (soboty, niedziele i święta się nie liczą, nigdy mniej niż „Od” z Czasu realizacji). Puste pole = stały Czas realizacji z zakładki Sklep.',
          },
        },
        {
          name: 'haslo',
          label: 'Hasło na stronie głównej',
          type: 'text',
          maxLength: MAKS_HASLO,
          validate: walidujKrotkiTekst(MAKS_HASLO),
          admin: {
            placeholder: DOMYSLNE_HASLO,
            description: `Duży napis na górze strony głównej. Puste pole = opis sklepu z zakładki Sklep, a bez niego „${DOMYSLNE_HASLO}”. Do ${MAKS_HASLO} znaków.`,
          },
        },
        {
          name: 'podtytul',
          label: 'Podtytuł strony głównej',
          type: 'textarea',
          maxLength: MAKS_PODTYTUL,
          validate: walidujKrotkiTekst(MAKS_PODTYTUL),
          admin: {
            rows: 2,
            description: `Zdanie pod hasłem. Puste pole = „Każdą rzecz drukujemy po złożeniu zamówienia. Zwykle wysyłamy w … dni roboczych.” z Czasem realizacji. Do ${MAKS_PODTYTUL} znaków.`,
          },
        },
        {
          name: 'wstepJakToDziala',
          label: 'Wstęp sekcji „Jak to działa”',
          type: 'textarea',
          maxLength: MAKS_WSTEP,
          validate: walidujKrotkiTekst(MAKS_WSTEP),
          admin: {
            rows: 2,
            placeholder: DOMYSLNY_WSTEP_JAK_TO_DZIALA,
            description: `Puste pole = „${DOMYSLNY_WSTEP_JAK_TO_DZIALA}” Trzy kroki pod spodem sklep układa sam z kolorów, Czasu realizacji i dostaw. Do ${MAKS_WSTEP} znaków.`,
          },
        },
        {
          name: 'oPracowni',
          label: 'O pracowni',
          type: 'textarea',
          maxLength: MAKS_O_PRACOWNI,
          validate: walidujKrotkiTekst(MAKS_O_PRACOWNI),
          admin: {
            rows: 5,
            description: `Opcjonalny tekst o Tobie i Twojej pracowni, pokazywany na stronie głównej nad pytaniami. Akapity oddziel pustą linią. Puste pole = bez tej sekcji. Do ${MAKS_O_PRACOWNI} znaków.`,
          },
        },
      ],
    },
  ],
}
