/**
 * Schemat danych formularza zamówienia — wspólny dla witryny (walidacja przed wysłaniem)
 * i serwera (`POST /api/zamowienie`). Bez importów serwerowych.
 *
 * Klient NIE wysyła cen ani pozycji: serwer czyta koszyk z bazy i liczy wszystko sam.
 * Jedyna kwota z formularza to `kwotaPokazana` — suma, którą klient widział w podsumowaniu. Serwer
 * jej nie używa do wyceny, tylko porównuje z własną: przy różnicy zamówienie nie powstaje.
 * Nieznane klucze (np. `kwota`, `cena`, `rabat`) są po cichu odrzucane przez schemat.
 */
import { z } from 'zod'

import { poleKoduRabatowego } from '@/lib/kody/zasady'

const WYMAGANE = 'To pole jest wymagane.'

const tekst = (max: number, komunikat = WYMAGANE) =>
  z
    .string({ error: komunikat })
    .trim()
    .min(1, { error: komunikat })
    .max(max, {
      error: `Najwyżej ${max} znaków.`,
    })

const opcjonalnyTekst = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { error: `Najwyżej ${max} znaków.` })
    .optional()
    .transform((w) => (w ? w : undefined))

/** Identyfikator dokumentu z bazy (SQLite: liczba; inne bazy: tekst). */
const idDokumentu = z.union(
  [z.number().int().positive(), z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)],
  { error: 'Nieprawidłowy identyfikator.' },
)

export const schematAdresu = z.object({
  imie: tekst(80),
  nazwisko: tekst(80),
  firma: opcjonalnyTekst(120),
  /** Ulica z numerem domu i mieszkania. */
  ulica: tekst(160),
  kodPocztowy: z
    .string({ error: WYMAGANE })
    .trim()
    .regex(/^\d{2}-\d{3}$/, { error: 'Kod pocztowy w formacie 00-000.' }),
  miasto: tekst(80),
  telefon: z
    .string({ error: WYMAGANE })
    .trim()
    .regex(/^\+?[0-9 ()-]{9,20}$/, { error: 'Podaj numer telefonu (9 cyfr, opcjonalnie z +48).' }),
})

export const schematZamowienia = z.object({
  koszyk: z.object({
    id: idDokumentu,
    /** Sekret koszyka gościa (z odpowiedzi przy tworzeniu koszyka). Zalogowany klient go nie podaje. */
    sekret: z
      .string()
      .regex(/^[a-f0-9]{40}$/, { error: 'Nieprawidłowy koszyk.' })
      .optional(),
  }),
  email: z
    .email({ error: 'Podaj poprawny adres e-mail.' })
    .max(254, { error: 'Adres e-mail jest za długi.' }),
  adres: schematAdresu,
  dostawa: z.object({
    /** `klucz` metody dostawy, np. "paczkomat" (`Dostawa.id` z `@/lib/sklep`). */
    klucz: tekst(64, 'Wybierz sposób dostawy.'),
    /** Kod punktu odbioru (np. paczkomatu „KRA01M”) — wymagany, gdy dostawa ma `wymagaPunktu`. */
    kodPunktu: z
      .string()
      .trim()
      .max(32, { error: 'Kod punktu jest za długi.' })
      .regex(/^[A-Za-z0-9-]*$/, {
        error: 'Kod punktu może zawierać tylko litery, cyfry i myślnik.',
      })
      .optional()
      .transform((w) => (w ? w.toUpperCase() : undefined)),
  }),
  platnosc: z.object({
    /** `id` z `pobierzDostawcowPlatnosci()`, np. "przelew". */
    dostawca: tekst(32, 'Wybierz sposób płatności.'),
  }),
  uwagi: opcjonalnyTekst(1000),
  /** Kod na darmową dostawę („Mam kod”); serwer sprawdza go od nowa (`@/lib/kody`). */
  kodRabatowy: poleKoduRabatowego,
  /**
   * Suma z podsumowania formularza w groszach (tylko do porównania z wyceną serwera). Bez pola
   * (np. starsza wersja strony w karcie przeglądarki) serwer nie ma z czym porównać i przyjmuje
   * zamówienie po swojej wycenie — tak jak dotąd.
   */
  kwotaPokazana: z
    .number({ error: 'Nieprawidłowa kwota.' })
    .int({ error: 'Nieprawidłowa kwota.' })
    .min(0, { error: 'Nieprawidłowa kwota.' })
    .max(1_000_000_000, { error: 'Nieprawidłowa kwota.' })
    .optional(),
  zgody: z.object({
    regulamin: z.literal(true, { error: 'Zaakceptuj regulamin sklepu, aby złożyć zamówienie.' }),
    marketing: z.boolean().optional().default(false),
  }),
})

/** Dane wysyłane przez formularz (przed walidacją, np. z `react-hook-form`). */
export type DaneZamowienia = z.input<typeof schematZamowienia>
/** Dane po walidacji i normalizacji (używa serwer). */
export type ZwalidowaneZamowienie = z.output<typeof schematZamowienia>
export type AdresDostawy = z.output<typeof schematAdresu>

/** Nagłówek z kluczem idempotencji (ponowne wysłanie z tym samym kluczem zwraca to samo zamówienie). */
export const NAGLOWEK_IDEMPOTENCJI = 'Idempotency-Key'
export const WZOR_KLUCZA_IDEMPOTENCJI = /^[A-Za-z0-9_-]{16,100}$/

/**
 * Błędy pól jako płaski słownik: ścieżka z kropkami → komunikat po polsku,
 * np. `{ "adres.kodPocztowy": "Kod pocztowy w formacie 00-000." }`.
 */
export type BledyPol = Record<string, string>

export function bledyZWalidacji(blad: z.ZodError): BledyPol {
  const bledy: BledyPol = {}
  for (const problem of blad.issues) {
    const sciezka = problem.path.map(String).join('.') || '_'
    if (!(sciezka in bledy)) bledy[sciezka] = problem.message
  }
  return bledy
}

/** Walidacja po stronie witryny (np. przed wysłaniem); serwer i tak sprawdza wszystko od nowa. */
export function sprawdzDaneZamowienia(
  dane: unknown,
): { ok: true; dane: ZwalidowaneZamowienie } | { ok: false; bledy: BledyPol } {
  const wynik = schematZamowienia.safeParse(dane)
  return wynik.success
    ? { ok: true, dane: wynik.data }
    : { ok: false, bledy: bledyZWalidacji(wynik.error) }
}
