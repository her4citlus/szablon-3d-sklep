import type { CollectionConfig } from 'payload'

import { adminOnly } from '@/access/adminOnly'
import { adminOnlyFieldAccess } from '@/access/adminOnlyFieldAccess'
import { publicAccess } from '@/access/publicAccess'
import { adminOrSelf } from '@/access/adminOrSelf'
import { checkRole } from '@/access/utilities'
import { GRUPY } from '@/panel/etykiety'

import { hakiBezpieczenstwaKont, opcjeAuthBezpieczenstwa } from './bezpieczenstwo'
import { rolaTylkoOdAdministratora } from './hooks/rolaTylkoOdAdministratora'
import { zamknietaPierwszaRejestracja } from './zamknietaPierwszaRejestracja'

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: 'Klient', plural: 'Klienci' },
  access: {
    // Do panelu wchodzi tylko administrator; klient z kontem loguje się na stronie sklepu.
    admin: ({ req: { user } }) => checkRole(['admin'], user),
    create: publicAccess,
    delete: adminOnly,
    read: adminOrSelf,
    unlock: adminOnly,
    update: adminOrSelf,
  },
  admin: {
    group: GRUPY.sprzedaz,
    description:
      'Konta klientów i administratorów sklepu. Administratora dodaje tylko inny administrator.',
    defaultColumns: ['email', 'name', 'roles', 'createdAt'],
    useAsTitle: 'email',
    listSearchableFields: ['email', 'name'],
  },
  auth: {
    tokenExpiration: 1209600,
    // Limity logowania, reset hasła, polityka haseł: ./bezpieczenstwo.ts (audyt A-05…A-20).
    ...opcjeAuthBezpieczenstwa,
    cookies: {
      // Ciasteczko sesji jest zawsze httpOnly (Payload); Lax blokuje wysyłkę z cudzych formularzy POST.
      sameSite: 'Lax',
      secure: process.env.NODE_ENV === 'production',
    },
  },
  // Pierwszego administratora tworzy polecenie na serwerze, nie formularz w przeglądarce.
  endpoints: [zamknietaPierwszaRejestracja],
  hooks: hakiBezpieczenstwaKont,
  fields: [
    {
      name: 'name',
      label: 'Imię i nazwisko',
      type: 'text',
    },
    {
      name: 'roles',
      label: 'Uprawnienia',
      type: 'select',
      access: {
        create: adminOnlyFieldAccess,
        read: adminOnlyFieldAccess,
        update: adminOnlyFieldAccess,
      },
      admin: {
        description:
          'Administrator ma dostęp do tego panelu i wszystkich zamówień. Klient widzi tylko swoje zamówienia na stronie sklepu.',
      },
      defaultValue: ['customer'],
      hasMany: true,
      hooks: {
        beforeChange: [rolaTylkoOdAdministratora],
      },
      options: [
        {
          label: 'Administrator (sprzedawca)',
          value: 'admin',
        },
        {
          label: 'Klient',
          value: 'customer',
        },
      ],
    },
    {
      name: 'orders',
      label: 'Zamówienia',
      type: 'join',
      collection: 'orders',
      on: 'customer',
      admin: {
        allowCreate: false,
        defaultColumns: ['numer', 'createdAt', 'amount', 'status'],
      },
    },
    {
      name: 'cart',
      label: 'Koszyki',
      type: 'join',
      collection: 'carts',
      on: 'customer',
      // Wtyczka sklepu (provider) i witryna (`PorzadekKoszyka`) czytają tylko `cart.docs[0]` jako
      // najnowszy koszyk klienta — kolejność ustawiona jawnie, a starszych koszyków nie pobieramy.
      defaultSort: '-createdAt',
      defaultLimit: 1,
      // Pole zostaje w API (witryna odtwarza z niego koszyk klienta); w panelu nie jest potrzebne.
      admin: {
        hidden: true,
        allowCreate: false,
        defaultColumns: ['id', 'createdAt', 'total', 'currency', 'items'],
      },
    },
    {
      name: 'addresses',
      label: 'Adresy',
      type: 'join',
      collection: 'addresses',
      on: 'customer',
      admin: {
        allowCreate: false,
        defaultColumns: ['id'],
      },
    },
  ],
}
