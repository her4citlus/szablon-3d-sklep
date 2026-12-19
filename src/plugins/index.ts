import { seoPlugin } from '@payloadcms/plugin-seo'
import { Plugin } from 'payload'
import { GenerateTitle, GenerateURL } from '@payloadcms/plugin-seo/types'
import { ecommercePlugin } from '@payloadcms/plugin-ecommerce'

import { Product } from '@/payload-types'
import { getServerSideURL } from '@/utilities/getURL'
import { ProductsCollection } from '@/collections/Products'
import { adminOrPublishedStatus } from '@/access/adminOrPublishedStatus'
import { adminOnlyFieldAccess } from '@/access/adminOnlyFieldAccess'
import { customerOnlyFieldAccess } from '@/access/customerOnlyFieldAccess'
import { isAdmin } from '@/access/isAdmin'
import { isDocumentOwner } from '@/access/isDocumentOwner'
import {
  OpcjeWariantowOverride,
  TypyWariantowOverride,
  WariantyOverride,
} from '@/collections/Warianty'
import { konfiguracjaWalut } from '@/lib/sklep/waluta'
import { walidacjaProduktu } from './walidacjaProduktu'
import { ZamowieniaOverride } from '@/collections/Zamowienia'
import { TransakcjeOverride } from '@/collections/Transakcje'
import { KoszykiOverride } from '@/collections/Koszyki'
import { dopasujPozycjeKoszyka } from '@/collections/KoszykiNapis'
import { kodyRabatowe } from '@/lib/kody/wtyczka'

/**
 * „Wygeneruj automatycznie” w zakładce SEO produktu: sama nazwa produktu — nazwę sklepu dopisuje
 * szablon tytułu witryny (`src/app/(app)/layout.tsx`), więc tu by się powtórzyła.
 */
const generateTitle: GenerateTitle<Product> = ({ doc }) => doc?.title ?? ''

/** Adres w podglądzie wyniku wyszukiwania: strona produktu w sklepie. */
const generateURL: GenerateURL<Product> = ({ doc }) => {
  const url = getServerSideURL()
  return doc?.slug ? `${url}/produkt/${doc.slug}` : url
}

/**
 * Kolejność ma znaczenie: wtyczka SEO przy starcie szuka kolekcji z polami SEO (generowanie tytułu
 * i adresu) i tylko dla nich wpuszcza do /api/plugin-seo/generate-*. Kolekcję produktów tworzy
 * wtyczka sklepu, więc SEO musi przyjść po niej — inaczej każde otwarcie produktu kończyło się
 * 403 z generate-url. Dostęp nadal sprawdza wtyczka (użytkownik panelu i prawo do dokumentu).
 */
export const plugins: Plugin[] = [
  ecommercePlugin({
    access: {
      adminOnlyFieldAccess,
      adminOrPublishedStatus,
      customerOnlyFieldAccess,
      isAdmin,
      isDocumentOwner,
    },
    addresses: {
      addressesCollectionOverride: ({ defaultCollection }) => ({
        ...defaultCollection,
        labels: { singular: 'Adres klienta', plural: 'Adresy klientów' },
        admin: {
          ...defaultCollection.admin,
          // Poza menu: klienci zarządzają adresami sami na koncie w sklepie.
          group: false,
          description:
            'Adresy zapisane przez klientów na ich kontach. Klienci zarządzają nimi sami.',
        },
      }),
    },
    // Koszyk gościa (z sekretem) zostaje; klient nie zapisuje `purchasedAt` ani cudzego `customer`.
    carts: {
      allowGuestCarts: true,
      cartsCollectionOverride: KoszykiOverride,
      cartItemMatcher: dopasujPozycjeKoszyka,
    },
    currencies: konfiguracjaWalut,
    customers: {
      slug: 'users',
    },
    orders: {
      // Numer, statusy sklepu, dostawa, płatność, migawka pozycji: src/collections/Zamowienia.
      ordersCollectionOverride: ZamowieniaOverride,
    },
    transactions: {
      transactionsCollectionOverride: TransakcjeOverride,
    },
    // Adaptery płatności wtyczki są wyłączone (brak endpointów /api/payments/*).
    // Zamówienie i płatność obsługuje własna warstwa: POST /api/zamowienie + src/platnosci/.
    payments: {
      paymentMethods: [],
    },
    products: {
      productsCollectionOverride: ProductsCollection,
      validation: walidacjaProduktu,
      variants: {
        variantsCollectionOverride: WariantyOverride,
        variantOptionsCollectionOverride: OpcjeWariantowOverride,
        variantTypesCollectionOverride: TypyWariantowOverride,
      },
    },
  }),
  seoPlugin({
    generateTitle,
    generateURL,
  }),
  kodyRabatowe,
]
