import { notFound } from 'next/navigation'

/**
 * Każdy adres, którego nie obsługuje żadna inna trasa. Bez tej strony nieznane adresy dostają
 * gołą stronę 404 Next.js, bo sklep i panel mają osobne układy główne; tak trafiają do
 * `not-found.tsx` w układzie sklepu (nagłówek, stopka, motyw).
 */
export default function NieznanyAdres(): never {
  notFound()
}
