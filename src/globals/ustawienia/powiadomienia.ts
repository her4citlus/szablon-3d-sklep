import type { Tab } from 'payload'

import { adminOnlyFieldAccess } from '@/access/adminOnlyFieldAccess'
import {
  MAKS_DLUGOSC_ADRESU_DISCORD,
  walidujWebhookDiscord,
} from '@/lib/powiadomienia/adresDiscord'

/**
 * Zakładka „Powiadomienia” w Ustawieniach sklepu: webhook Discord sprzedawcy.
 * Adres webhooka to sekret — grupa czytelna i zapisywalna tylko dla administratora (global jest
 * publiczny, więc bez tego trafiłby do odpowiedzi `/api/globals/ustawienia-sklepu`). Serwer czyta
 * go z `overrideAccess: true` wyłącznie w `src/lib/zamowienie/discord.ts`.
 */
export const zakladkaPowiadomienia: Tab = {
  label: 'Powiadomienia',
  fields: [
    {
      name: 'powiadomienia',
      label: 'Powiadomienia na Discord',
      type: 'group',
      access: {
        read: adminOnlyFieldAccess,
        create: adminOnlyFieldAccess,
        update: adminOnlyFieldAccess,
      },
      admin: {
        description:
          'Sklep napisze na wybranym kanale Discord po każdym nowym zamówieniu i po zaksięgowaniu wpłaty: numer, kwota, płatność, dostawa, rzeczy i odnośnik do zamówienia w panelu. Z danych klienta tylko imię i miejscowość.',
      },
      fields: [
        {
          name: 'webhookDiscord',
          label: 'Adres webhooka Discord',
          type: 'text',
          maxLength: MAKS_DLUGOSC_ADRESU_DISCORD,
          validate: walidujWebhookDiscord,
          hooks: {
            beforeValidate: [({ value }) => (typeof value === 'string' ? value.trim() : value)],
          },
          admin: {
            autoComplete: 'off',
            placeholder: 'https://discord.com/api/webhooks/…',
            description:
              'Na Discordzie: Ustawienia kanału → Integracje → Webhooki → Nowy webhook → Kopiuj adres URL webhooka. Wklej go tutaj i zapisz. Nikomu go nie pokazuj: kto zna ten adres, może pisać na Twoim kanale. Puste pole = bez powiadomień.',
          },
        },
        {
          name: 'probaDiscord',
          type: 'ui',
          admin: {
            components: { Field: '@/panel/ustawienia/ProbaDiscord#ProbaDiscord' },
          },
        },
      ],
    },
  ],
}
