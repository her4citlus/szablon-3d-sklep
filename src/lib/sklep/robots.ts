/**
 * Reguły pliku robots.txt jako czysta funkcja adresu sklepu (testy: tests/int/seo.int.spec.ts).
 */
import type { MetadataRoute } from 'next'

import { czyAdresLokalny } from '@/lib/bezpieczenstwo/srodowisko.mjs'

/** Strony konta, zamówienia, panelu i API nie są dla wyszukiwarek. */
const ZAKAZANE = [
  '/admin',
  '/api',
  '/konto',
  '/logowanie',
  '/rejestracja',
  '/zapomnialem-hasla',
  '/reset-hasla',
  '/wyloguj',
  '/zamowienie',
]

/**
 * Pliki zdjęć leżą pod /api, a ich adresy trafiają do og:image i JSON-LD produktu, więc
 * wyszukiwarka musi je pobrać. Dłuższa reguła Allow wygrywa z krótszym Disallow: /api.
 */
const DOZWOLONE = ['/', '/api/media/file/']

/**
 * Reguły dla adresu sklepu. Kopia na komputerze (localhost, 127.0.0.1) nie powinna trafić do
 * wyników wyszukiwania, więc dostaje zakaz całości.
 */
export function regulyRobotow(adresSklepu: string): MetadataRoute.Robots['rules'] {
  if (czyAdresLokalny(adresSklepu)) return [{ userAgent: '*', disallow: '/' }]
  return [{ userAgent: '*', allow: DOZWOLONE, disallow: ZAKAZANE }]
}
