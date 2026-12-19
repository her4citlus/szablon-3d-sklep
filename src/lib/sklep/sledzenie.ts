/**
 * Odnośnik „Śledź przesyłkę” z przewoźnika i numeru przesyłki (pola „Przewoźnik” i „Numer
 * przesyłki” z przycisku „Wysłane” w panelu). Przewoźnik to wolny tekst, więc rozpoznajemy go
 * po nazwie; gdy pole jest puste, podpowiedzią jest nazwa sposobu dostawy (np. „InPost Paczkomat”).
 * Nieznany przewoźnik albo brak numeru = brak odnośnika (klient widzi sam numer).
 * Czysta funkcja bez importów serwerowych: e-mail, strona zamówienia klienta i panel.
 */

export type Przewoznik = 'inpost' | 'dpd' | 'dhl' | 'poczta-polska' | 'orlen-paczka'

interface OpisPrzewoznika {
  nazwa: string
  /** Fragmenty nazwy (małe litery, bez polskich znaków i spacji), po których go rozpoznajemy. */
  rozpoznaj: readonly string[]
  adres: (numer: string) => string
}

export const PRZEWOZNICY: Record<Przewoznik, OpisPrzewoznika> = {
  inpost: {
    nazwa: 'InPost',
    rozpoznaj: ['inpost', 'paczkomat'],
    adres: (n) => `https://inpost.pl/sledzenie-przesylek?number=${n}`,
  },
  dpd: {
    nazwa: 'DPD',
    rozpoznaj: ['dpd'],
    adres: (n) => `https://tracktrace.dpd.com.pl/parcelDetails?typ=1&p1=${n}`,
  },
  dhl: {
    nazwa: 'DHL',
    rozpoznaj: ['dhl'],
    adres: (n) => `https://www.dhl.com/pl-pl/home/sledzenie-przesylek.html?tracking-id=${n}`,
  },
  'poczta-polska': {
    nazwa: 'Poczta Polska',
    rozpoznaj: ['pocztapolska', 'pocztex', 'envelo'],
    adres: (n) => `https://emonitoring.poczta-polska.pl/?numer=${n}`,
  },
  'orlen-paczka': {
    nazwa: 'ORLEN Paczka',
    rozpoznaj: ['orlen', 'ruchpaczka', 'paczkawruchu'],
    adres: (n) => `https://www.orlenpaczka.pl/sledz-paczke/?numer=${n}`,
  },
}

/** Nazwy do podpowiedzi w polu „Przewoźnik” w panelu. */
export const NAZWY_PRZEWOZNIKOW = Object.values(PRZEWOZNICY).map((p) => p.nazwa)

const uprosc = (tekst: string): string =>
  tekst
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ł/g, 'l')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

/** Przewoźnik rozpoznany po nazwie albo null. */
export function rozpoznajPrzewoznika(tekst: string | null | undefined): Przewoznik | null {
  const prosty = uprosc(tekst ?? '')
  if (!prosty) return null
  const znaleziony = (Object.keys(PRZEWOZNICY) as Przewoznik[]).find((klucz) =>
    PRZEWOZNICY[klucz].rozpoznaj.some((fragment) => prosty.includes(fragment)),
  )
  return znaleziony ?? null
}

export interface DaneSledzenia {
  przewoznik?: string | null
  numer?: string | null
  /** Nazwa sposobu dostawy z zamówienia — gdy przewoźnik nie został wpisany. */
  nazwaDostawy?: string | null
}

/** Adres strony śledzenia przesyłki albo null (brak numeru albo nieznany przewoźnik). */
export function adresSledzenia({ przewoznik, numer, nazwaDostawy }: DaneSledzenia): string | null {
  // Na etykiecie numer bywa ze spacjami („6200 1234 5678”); przewoźnicy szukają go bez nich.
  const czystyNumer = (numer ?? '').replace(/\s+/g, '')
  if (!czystyNumer) return null
  // Wpisany przewoźnik ma pierwszeństwo: „GLS” przy dostawie „InPost Kurier” to nie InPost.
  const rozpoznany = przewoznik?.trim()
    ? rozpoznajPrzewoznika(przewoznik)
    : rozpoznajPrzewoznika(nazwaDostawy)
  return rozpoznany ? PRZEWOZNICY[rozpoznany].adres(encodeURIComponent(czystyNumer)) : null
}
