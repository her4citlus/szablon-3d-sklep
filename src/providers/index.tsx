import { AuthProvider } from '@/providers/Auth'
import { EcommerceProvider } from '@payloadcms/plugin-ecommerce/client/react'
import React from 'react'

import { PorzadekKoszyka } from '@/components/sklep/koszyk/PorzadekKoszyka'
import { DostawcaSzuflady } from '@/components/sklep/koszyk/Szuflada'
import { konfiguracjaWalut } from '@/lib/sklep/waluta'

/**
 * Sesja klienta i koszyk z wtyczki sklepu. Płatności nie idą przez wtyczkę: zamówienie składa
 * `POST /api/zamowienie` (src/lib/zamowienie), więc lista `paymentMethods` zostaje pusta.
 */
export const Providers: React.FC<{
  children: React.ReactNode
}> = ({ children }) => {
  return (
    <AuthProvider>
      <EcommerceProvider
        enableVariants={true}
        currenciesConfig={konfiguracjaWalut}
        api={{
          cartsFetchQuery: {
            depth: 2,
            // `purchasedAt` mówi, że koszyk jest już zamówiony (PorzadekKoszyka go wtedy odkłada).
            select: { purchasedAt: true },
            populate: {
              products: {
                slug: true,
                title: true,
                gallery: true,
                inventory: true,
                // Dopłata za własny napis w cenie pozycji (`@/lib/sklep/koszyk`).
                wlasnyNapis: true,
              },
              variants: {
                title: true,
                inventory: true,
              },
            },
          },
        }}
      >
        <PorzadekKoszyka>
          <DostawcaSzuflady>{children}</DostawcaSzuflady>
        </PorzadekKoszyka>
      </EcommerceProvider>
    </AuthProvider>
  )
}
