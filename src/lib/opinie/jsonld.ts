/**
 * Ocena produktu w danych strukturalnych (schema.org `AggregateRating`). Dokładana do obiektu
 * z `jsonLdProduktu` tylko wtedy, gdy produkt ma widoczne opinie — pusta ocena łamie wytyczne
 * wyszukiwarek.
 */
import { MAKS_OCENA, MIN_OCENA } from './walidacja'

export interface PodsumowanieOcen {
  liczba: number
  srednia: number
}

export function ocenaJsonLd(podsumowanie: PodsumowanieOcen): Record<string, unknown> {
  if (podsumowanie.liczba <= 0) return {}
  return {
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: podsumowanie.srednia.toFixed(1),
      reviewCount: podsumowanie.liczba,
      bestRating: MAKS_OCENA,
      worstRating: MIN_OCENA,
    },
  }
}
