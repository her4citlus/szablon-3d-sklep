/**
 * Stany opinii. Plik bez importów serwerowych — używają go kolekcja, panel i witryna.
 */

export const STANY_OPINII = ['czeka', 'widoczna', 'ukryta'] as const

export type StanOpinii = (typeof STANY_OPINII)[number]

/** Nowa opinia czeka, aż sprzedawca ją przeczyta i zatwierdzi. */
export const STAN_POCZATKOWY_OPINII: StanOpinii = 'czeka'

export const ETYKIETY_STANU_OPINII: Record<StanOpinii, string> = {
  czeka: 'Czeka na zatwierdzenie',
  widoczna: 'Widoczna',
  ukryta: 'Ukryta',
}

export function czyStanOpinii(wartosc: unknown): wartosc is StanOpinii {
  return typeof wartosc === 'string' && (STANY_OPINII as readonly string[]).includes(wartosc)
}
