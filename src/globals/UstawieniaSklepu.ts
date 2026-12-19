import type { Field, GlobalConfig } from 'payload'

import { adminOnly } from '@/access/adminOnly'
import { adminOnlyFieldAccess } from '@/access/adminOnlyFieldAccess'
import { zakladkaPowiadomienia } from '@/globals/ustawienia/powiadomienia'
import { zakladkaUrlop } from '@/globals/ustawienia/urlop'
import { odswiezGlobalPoZmianie } from '@/lib/sklep/odswiezanie'
import { walidujZakresDni } from '@/lib/sklep/tresci'
import { AKCENTY, MIN_DNI_NA_ODSTAPIENIE, MOTYWY } from '@/lib/sklep/stale'
import { zakladkaTresci } from '@/globals/ustawienia/zakladkaTresci'
import { GRUPY } from '@/panel/etykiety'
import { zakladkaBezFirmy } from './ustawienia/bezFirmy'
import { zakladkaDrukZPliku } from './ustawienia/drukZPliku'
import { komponentyKwoty, walidujGrosze } from '@/panel/kwota/pole'
import {
  walidujAkcent,
  walidujKodPocztowy,
  walidujNip,
  walidujRachunek,
  walidujTelefon,
} from '@/panel/walidacje'

const poleAkcentu: Field = {
  name: 'akcent',
  label: 'Kolor akcentu',
  type: 'text',
  required: true,
  defaultValue: AKCENTY[0].hex,
  // Format #RRGGBB i kontrast tekstu na przyciskach co najmniej 4,5:1 (`@/lib/sklep/kontrast`).
  validate: walidujAkcent,
  hooks: {
    // Jedna postać w bazie: wielkie litery, bez spacji.
    beforeValidate: [
      ({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value),
    ],
  },
  admin: {
    description:
      'Kolor głównego przycisku i licznika koszyka. Wybierz jeden z pięciu gotowych albo podaj własny.',
    components: { Field: '@/panel/ustawienia/PoleAkcentu#PoleAkcentu' },
  },
}

const zakladkaSklep: Field[] = [
  { name: 'nazwa', label: 'Nazwa sklepu', type: 'text', required: true, defaultValue: 'Sklep' },
  {
    name: 'podpis',
    label: 'Podpis pod nazwą',
    type: 'text',
    admin: { description: 'Jedno krótkie zdanie, np. „Wydruki 3D na biurko i do domu”.' },
  },
  {
    name: 'opis',
    label: 'Opis sklepu',
    type: 'textarea',
    admin: { description: 'Pokazywany w wyszukiwarkach i przy udostępnianiu strony.' },
  },
  {
    name: 'logo',
    label: 'Logo',
    type: 'upload',
    relationTo: 'media',
    admin: {
      description:
        'Opcjonalne. Bez logo w nagłówku sklepu i panelu jest sama nazwa. Najlepiej plik PNG lub WebP z przezroczystym tłem.',
    },
  },
  {
    type: 'row',
    fields: [
      { name: 'email', label: 'E-mail kontaktowy', type: 'email' },
      { name: 'telefon', label: 'Telefon kontaktowy', type: 'text', validate: walidujTelefon },
    ],
  },
  {
    name: 'czasOdpowiedzi',
    label: 'Czas odpowiedzi na wiadomości',
    type: 'text',
    maxLength: 120,
    admin: {
      description:
        'Np. „zwykle w ciągu jednego dnia roboczego”. Pokazywany na stronie Kontakt; puste pole = bez tej informacji.',
    },
  },
  {
    type: 'row',
    fields: [
      { name: 'discord', label: 'Discord (adres zaproszenia)', type: 'text' },
      { name: 'instagram', label: 'Instagram (adres profilu)', type: 'text' },
    ],
  },
  {
    name: 'czasRealizacji',
    label: 'Czas realizacji zamówienia (dni robocze)',
    type: 'group',
    fields: [
      {
        type: 'row',
        fields: [
          { name: 'odDni', label: 'Od', type: 'number', min: 0, required: true, defaultValue: 3 },
          {
            name: 'doDni',
            label: 'Do',
            type: 'number',
            min: 0,
            required: true,
            defaultValue: 5,
            // Ten sam zakres widać na stronie głównej, produkcie i w regulaminie („3–5 dni”).
            validate: (
              wartosc: number | null | undefined,
              { siblingData }: { siblingData: unknown },
            ) =>
              walidujZakresDni(
                (siblingData as { odDni?: number | null } | undefined)?.odDni,
                wartosc,
              ),
          },
        ],
      },
    ],
  },
]

const zakladkaWyglad: Field[] = [
  {
    name: 'motyw',
    label: 'Motyw sklepu',
    type: 'select',
    required: true,
    defaultValue: 'jasny',
    options: MOTYWY.map((m) => ({ label: m === 'jasny' ? 'Jasny' : 'Nocny', value: m })),
    admin: { description: 'Motyw, który widzi klient po wejściu do sklepu.' },
  },
  poleAkcentu,
]

const zakladkaSprzedawca: Field[] = [
  {
    name: 'sprzedawca',
    label: 'Dane sprzedawcy',
    type: 'group',
    admin: {
      description:
        'Pokazywane w stopce i regulaminie. Klient musi wiedzieć, od kogo kupuje; wymaga ich też Przelewy24.',
    },
    fields: [
      {
        type: 'row',
        fields: [
          {
            name: 'nazwa',
            label: 'Imię i nazwisko albo nazwa firmy',
            type: 'text',
            maxLength: 140,
          },
          {
            name: 'nip',
            label: 'NIP',
            type: 'text',
            validate: walidujNip,
            admin: { description: 'Zostaw puste, jeśli sprzedajesz bez firmy.' },
          },
        ],
      },
      {
        type: 'row',
        fields: [
          { name: 'ulica', label: 'Ulica i numer', type: 'text', maxLength: 140 },
          {
            name: 'kodPocztowy',
            label: 'Kod pocztowy',
            type: 'text',
            validate: walidujKodPocztowy,
          },
          { name: 'miasto', label: 'Miejscowość', type: 'text', maxLength: 80 },
        ],
      },
    ],
  },
]

/** Szerokość pola w rzędzie dwóch pól. */
const POL_RZEDU = '50%'

const zakladkaPlatnosci: Field[] = [
  {
    name: 'platnosci',
    label: 'Przelew i BLIK na telefon',
    type: 'group',
    // Global jest publiczny (nazwa, kolory, stopka), a rachunek i telefon BLIK klient dostaje tylko
    // w instrukcji przelewu swojego zamówienia — serwer czyta je z `overrideAccess: true`.
    access: { read: adminOnlyFieldAccess },
    admin: {
      description:
        'Te dane klient dostaje po złożeniu zamówienia z płatnością przelewem. Tytułem przelewu jest numer zamówienia. Płatności online (np. Stripe) włącza się w pliku .env — stan widać na pulpicie.',
    },
    // Stała szerokość pól (pół rzędu): bez niej Payload dzieli rząd według treści opisów
    // i drugi rząd nie stał równo pod pierwszym.
    fields: [
      {
        type: 'row',
        fields: [
          {
            name: 'odbiorca',
            label: 'Odbiorca przelewu',
            type: 'text',
            maxLength: 140,
            admin: { width: POL_RZEDU },
          },
          {
            name: 'numerRachunku',
            label: 'Numer rachunku',
            type: 'text',
            validate: walidujRachunek,
            admin: {
              width: POL_RZEDU,
              description: '26 cyfr, można z „PL” na początku i ze spacjami.',
            },
          },
        ],
      },
      {
        type: 'row',
        fields: [
          {
            name: 'telefonBlik',
            label: 'Telefon do przelewu BLIK',
            type: 'text',
            validate: walidujTelefon,
            admin: { width: POL_RZEDU },
          },
          {
            name: 'dopisek',
            label: 'Dopisek dla klienta',
            type: 'text',
            maxLength: 300,
            admin: { width: POL_RZEDU, description: 'Np. „Wysyłamy po zaksięgowaniu wpłaty”.' },
          },
        ],
      },
    ],
  },
]

const zakladkaZwroty: Field[] = [
  {
    name: 'zwroty',
    label: 'Zwroty i dokumenty sklepu',
    type: 'group',
    admin: {
      description:
        'Te dane trafiają na strony Zwroty i reklamacje, Regulamin i Polityka prywatności. Teksty tych stron to wzór, nie porada prawna — przed otwarciem sklepu daj je do sprawdzenia prawnikowi.',
    },
    fields: [
      {
        type: 'row',
        fields: [
          {
            name: 'dniNaOdstapienie',
            label: 'Dni na odstąpienie od umowy',
            type: 'number',
            required: true,
            defaultValue: MIN_DNI_NA_ODSTAPIENIE,
            min: MIN_DNI_NA_ODSTAPIENIE,
            max: 365,
            validate: (wartosc: number | null | undefined) =>
              Number.isInteger(wartosc) && (wartosc as number) >= MIN_DNI_NA_ODSTAPIENIE
                ? true
                : `Podaj liczbę całkowitą dni, co najmniej ${MIN_DNI_NA_ODSTAPIENIE} (minimum z ustawy o prawach konsumenta).`,
            admin: {
              description:
                'Co najmniej 14 dni od otrzymania rzeczy. Ta sama liczba jest na stronie Zwroty i reklamacje i na karcie produktu.',
            },
          },
          {
            name: 'kosztOdeslania',
            label: 'Kto płaci za odesłanie rzeczy',
            type: 'select',
            required: true,
            defaultValue: 'klient',
            options: [
              { label: 'Klient', value: 'klient' },
              { label: 'Sprzedawca', value: 'sprzedawca' },
            ],
            admin: { description: 'Przy odstąpieniu od umowy.' },
          },
        ],
      },
      {
        name: 'adres',
        label: 'Adres do zwrotów',
        type: 'textarea',
        maxLength: 300,
        admin: {
          description:
            'Gdzie klient odsyła rzeczy. Puste pole = adres sprzedawcy z zakładki Sprzedawca.',
        },
      },
      {
        name: 'obowiazujeOd',
        label: 'Regulamin i polityka prywatności obowiązują od',
        type: 'date',
        admin: {
          date: { pickerAppearance: 'dayOnly' },
          description: 'Puste pole = strony bez daty. Zmień datę, gdy zmieniasz treść dokumentów.',
        },
      },
    ],
  },
]

const zakladkaDostawa: Field[] = [
  {
    name: 'darmowaDostawaOdGroszy',
    label: 'Darmowa dostawa od kwoty',
    type: 'number',
    min: 0,
    validate: walidujGrosze,
    admin: {
      description:
        'Kwota w złotych, np. 250,00. Zostaw puste, jeśli nie dajesz darmowej dostawy. Sposoby i ceny dostawy ustawiasz w menu Ustawienia → Dostawy.',
      components: komponentyKwoty(),
    },
  },
]

export const UstawieniaSklepu: GlobalConfig = {
  slug: 'ustawienia-sklepu',
  label: 'Ustawienia sklepu',
  access: {
    read: () => true,
    update: adminOnly,
  },
  admin: { group: GRUPY.ustawienia },
  hooks: { afterChange: [odswiezGlobalPoZmianie] },
  fields: [
    {
      type: 'tabs',
      tabs: [
        { label: 'Sklep', fields: zakladkaSklep },
        { label: 'Wygląd', fields: zakladkaWyglad },
        { label: 'Sprzedawca', fields: zakladkaSprzedawca },
        { label: 'Płatności', fields: zakladkaPlatnosci },
        { label: 'Zwroty i dokumenty', fields: zakladkaZwroty },
        { label: 'Dostawa', fields: zakladkaDostawa },
        zakladkaPowiadomienia,
        zakladkaUrlop,
        zakladkaBezFirmy,
        zakladkaDrukZPliku,
        zakladkaTresci,
      ],
    },
  ],
}
