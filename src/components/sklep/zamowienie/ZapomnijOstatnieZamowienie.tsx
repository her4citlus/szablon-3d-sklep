'use client'

import { useEffect } from 'react'

import { zapomnijOstatnieZamowienie } from './ostatnieZamowienie'

/**
 * Na stronie zamówienia, które nie czeka już na płatność (opłacone albo anulowane): kasuje skrót
 * do tego zamówienia z pamięci karty. Skrót służy tylko drodze z pustego koszyka do zamówienia.
 */
export function ZapomnijOstatnieZamowienie() {
  useEffect(() => {
    zapomnijOstatnieZamowienie()
  }, [])
  return null
}
