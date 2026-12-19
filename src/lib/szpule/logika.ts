/**
 * Stan szpul filamentu — logika bez bazy (wolno jej używać w testach i komponentach).
 *
 * Sprzedawca przy kolorze filamentu może wpisać, ile gramów zostało na szpulach. Puste pole znaczy
 * „nie liczę” i wtedy nic się nie zmienia: ani odejmowanie, ani znacznik „chwilowo brak”.
 * Gramy na rzecz to waga gotowego produktu × sztuki — tak samo jak szacunek na pulpicie
 * (`src/panel/pulpit/dane.ts`, `wagiProduktow`).
 */

/** Próg „kończy się”, gdy sprzedawca zostawi pole „Ostrzegaj poniżej” puste. */
export const PROG_DOMYSLNY_G = 200

/** Pola stanu szpul przy kolorze (kolekcja `variantOptions`). */
export interface StanSzpuli {
  zostaloG?: number | null
  ostrzegajPonizejG?: number | null
  samOznaczBrak?: boolean | null
  chwilowoBrak?: boolean | null
  brakAutomatyczny?: boolean | null
}

export interface Znacznik {
  chwilowoBrak: boolean
  brakAutomatyczny: boolean
}

/** Czy sprzedawca liczy filament w tym kolorze (wpisał stan). */
export function czyLiczony(zostaloG: unknown): zostaloG is number {
  return typeof zostaloG === 'number' && Number.isFinite(zostaloG)
}

export function progOstrzezenia(stan: Pick<StanSzpuli, 'ostrzegajPonizejG'>): number {
  const prog = stan.ostrzegajPonizejG
  return typeof prog === 'number' && Number.isFinite(prog) && prog >= 0 ? prog : PROG_DOMYSLNY_G
}

/** Stan po zużyciu `gramy`: nigdy poniżej zera; niepoprawne gramy nic nie zmieniają. */
export function odejmij(zostaloG: number, gramy: number): number {
  if (!Number.isFinite(gramy) || gramy <= 0) return zostaloG
  return Math.max(0, zostaloG - gramy)
}

/** Czy filamentu zabrakło: zero albo mniej niż na najmniejszą rzecz w tym kolorze. */
export function czyZabraklo(zostaloG: number, najmniejszaRzeczG: number | null): boolean {
  return zostaloG <= 0 || (najmniejszaRzeczG != null && zostaloG < najmniejszaRzeczG)
}

/**
 * Znacznik „chwilowo brak” po zmianie stanu koloru.
 * - pole stanu puste: bez zmian;
 * - sprzedawca sam zmienił znacznik: jego decyzja zostaje, „automatycznie” znika;
 * - zabrakło i przełącznik włączony: kolor dostaje znacznik, oznaczony jako automatyczny;
 * - znacznik automatyczny znika, gdy stan wróci do progu ostrzegania i wystarcza na najmniejszą rzecz.
 *   Ręcznego znacznika sprzedawcy uzupełnienie nie zdejmuje.
 */
export function znacznikBraku(
  stan: StanSzpuli,
  najmniejszaRzeczG: number | null,
  recznaDecyzja: boolean,
): Znacznik {
  const brak = Boolean(stan.chwilowoBrak)
  const automatyczny = brak && Boolean(stan.brakAutomatyczny)
  if (recznaDecyzja) return { chwilowoBrak: brak, brakAutomatyczny: false }
  if (!czyLiczony(stan.zostaloG)) return { chwilowoBrak: brak, brakAutomatyczny: automatyczny }

  const zabraklo = czyZabraklo(stan.zostaloG, najmniejszaRzeczG)
  if (zabraklo && stan.samOznaczBrak && !brak) {
    return { chwilowoBrak: true, brakAutomatyczny: true }
  }
  if (automatyczny && !zabraklo && stan.zostaloG >= progOstrzezenia(stan)) {
    return { chwilowoBrak: false, brakAutomatyczny: false }
  }
  return { chwilowoBrak: brak, brakAutomatyczny: automatyczny }
}

type Odnosnik = number | { id: number } | null | undefined

const idZ = (w: unknown): number | null => {
  if (typeof w === 'number') return w
  if (w && typeof w === 'object' && typeof (w as { id?: unknown }).id === 'number') {
    return (w as { id: number }).id
  }
  return null
}

export interface PozycjaDoZuzycia {
  product?: Odnosnik
  variant?: Odnosnik
  quantity: number
}

/**
 * Gramy filamentu na kolor (id opcji koloru) dla pozycji zamówienia.
 * `wagiProduktow` — id produktu → waga gotowego produktu (g); `kolorWariantu` — id wariantu → id koloru.
 * Pozycje bez wagi, bez wariantu albo bez koloru nie zużywają nic.
 */
export function gramyNaKolory(
  pozycje: readonly PozycjaDoZuzycia[],
  wagiProduktow: ReadonlyMap<number, number>,
  kolorWariantu: ReadonlyMap<number, number>,
): Map<number, number> {
  const wynik = new Map<number, number>()
  for (const pozycja of pozycje) {
    const produkt = idZ(pozycja.product)
    const wariant = idZ(pozycja.variant)
    const waga = produkt != null ? wagiProduktow.get(produkt) : undefined
    const kolor = wariant != null ? kolorWariantu.get(wariant) : undefined
    if (waga == null || kolor == null || !(pozycja.quantity > 0)) continue
    wynik.set(kolor, (wynik.get(kolor) ?? 0) + waga * pozycja.quantity)
  }
  return wynik
}

/** Kolor z wpisanym stanem — wejście zestawienia na pulpicie. */
export interface KolorZeStanem {
  id: number
  nazwa: string
  zostaloG: number | null
  ostrzegajPonizejG: number | null
  chwilowoBrak: boolean
}

export type StanKoloru = 'brak' | 'nie-wystarczy' | 'konczy-sie' | 'ok'

export interface WierszSzpul {
  id: number
  nazwa: string
  zostaloG: number
  progG: number
  /** Szacunek na opłacone zamówienia (0, gdy nic nie czeka na druk w tym kolorze). */
  potrzebaG: number
  wystarczy: boolean
  stan: StanKoloru
}

const KOLEJNOSC: Record<StanKoloru, number> = {
  brak: 0,
  'nie-wystarczy': 1,
  'konczy-sie': 2,
  ok: 3,
}

/**
 * Wiersze sekcji „Filament” na pulpicie: liczone kolory, które się kończą, których brakuje albo na
 * które czekają zamówienia. Zapotrzebowanie łączone po nazwie koloru (tak grupuje je pulpit).
 */
export function zestawienieSzpul(
  kolory: readonly KolorZeStanem[],
  zapotrzebowanie: readonly { kolor: string; gramy: number }[],
): WierszSzpul[] {
  const potrzeby = new Map(zapotrzebowanie.map((z) => [z.kolor, z.gramy]))
  const wiersze: WierszSzpul[] = []
  for (const kolor of kolory) {
    if (!czyLiczony(kolor.zostaloG)) continue
    const progG = progOstrzezenia(kolor)
    const potrzebaG = potrzeby.get(kolor.nazwa) ?? 0
    const wystarczy = potrzebaG <= kolor.zostaloG
    const stan: StanKoloru =
      kolor.zostaloG <= 0 || kolor.chwilowoBrak
        ? 'brak'
        : !wystarczy
          ? 'nie-wystarczy'
          : kolor.zostaloG < progG
            ? 'konczy-sie'
            : 'ok'
    if (stan === 'ok' && potrzebaG === 0) continue
    wiersze.push({
      id: kolor.id,
      nazwa: kolor.nazwa,
      zostaloG: kolor.zostaloG,
      progG,
      potrzebaG,
      wystarczy,
      stan,
    })
  }
  return wiersze.sort(
    (a, b) => KOLEJNOSC[a.stan] - KOLEJNOSC[b.stan] || a.nazwa.localeCompare(b.nazwa, 'pl'),
  )
}
