/**
 * Walidacja opinii kupującego. Plik bez importów serwerowych — formularz na stronie zamówienia
 * używa tych samych limitów co endpoint (`./endpoint.ts`), ale decyduje zawsze serwer.
 */

export const MIN_OCENA = 1
export const MAKS_OCENA = 5
export const MIN_DLUGOSC_TRESCI = 3
export const MAKS_DLUGOSC_TRESCI = 600
export const MAKS_DLUGOSC_PODPISU = 40
export const MAKS_DLUGOSC_ODPOWIEDZI = 1000

export interface DaneOpinii {
  ocena: number
  tresc: string
  podpis: string
}

export type BledyOpinii = Partial<Record<keyof DaneOpinii, string>>

export type WynikSprawdzenia = { ok: true; dane: DaneOpinii } | { ok: false; bledy: BledyOpinii }

// Znaki sterujące C0/C1 (poza nowym wierszem i tabulatorem, które zamieniamy niżej), znaki zmiany
// kierunku tekstu (mogą odwrócić kolejność liter w opinii albo w podpisie) i znaki o zerowej
// szerokości. Budowane z kodów, żeby w pliku nie stały niewidoczne znaki.
const ZAKRESY_USUWANE: [number, number][] = [
  [0x00, 0x08],
  [0x0b, 0x1f],
  [0x7f, 0x9f],
  [0x200b, 0x200f],
  [0x202a, 0x202e],
  [0x2060, 0x2069],
  [0xfeff, 0xfeff],
]
const kod = (n: number): string => `\\u${n.toString(16).padStart(4, '0')}`
const ZNAKI_USUWANE = new RegExp(
  `[${ZAKRESY_USUWANE.map(([od, doZnaku]) => (od === doZnaku ? kod(od) : `${kod(od)}-${kod(doZnaku)}`)).join('')}]`,
  'g',
)

/**
 * Tekst od klienta do zapisania: bez znaków sterujących i znaków kierunku, z jednolitymi końcami
 * wierszy, bez serii spacji i więcej niż jednego pustego wiersza z rzędu, bez spacji na brzegach.
 */
export function oczyscTekst(tekst: string): string {
  return tekst
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, ' ')
    .replace(ZNAKI_USUWANE, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Liczba znaków tak, jak widzi ją klient (emotka to jeden znak, nie dwie jednostki UTF-16). */
export const liczbaZnakow = (tekst: string): number => [...tekst].length

const WIELKA = (slowo: string): string =>
  slowo.charAt(0).toLocaleUpperCase('pl-PL') + slowo.slice(1)

// Samo imię (z łącznikiem: „Zofia-Maria”) albo imię i pierwsza litera nazwiska z kropką lub bez.
const WZOR_PODPISU = /^(\p{L}[\p{L}'’-]{1,29})(?: (\p{L})\.?)?$/u

/**
 * Podpis w jednym zapisie („Anna K.”, „Perun”) albo `null`, gdy to nie jest imię z inicjałem
 * (pełne nazwisko, e-mail, telefon, znaczniki HTML — opinia nie publikuje pełnych danych).
 */
export function normalizujPodpis(surowy: string): string | null {
  const podpis = oczyscTekst(surowy).replace(/\n/g, ' ')
  if (liczbaZnakow(podpis) > MAKS_DLUGOSC_PODPISU) return null
  const dopasowanie = WZOR_PODPISU.exec(podpis)
  if (!dopasowanie?.[1]) return null
  const imie = WIELKA(dopasowanie[1])
  const inicjal = dopasowanie[2]
  return inicjal ? `${imie} ${inicjal.toLocaleUpperCase('pl-PL')}.` : imie
}

/** Proponowany podpis z adresu dostawy: pierwsze imię i pierwsza litera nazwiska. */
export function podpisZAdresu(
  imie: string | null | undefined,
  nazwisko: string | null | undefined,
): string {
  const pierwszeImie = imie?.trim().split(/\s+/)[0] ?? ''
  if (!pierwszeImie) return ''
  const inicjal = nazwisko?.trim().charAt(0) ?? ''
  return normalizujPodpis(inicjal ? `${pierwszeImie} ${inicjal}` : pierwszeImie) ?? ''
}

const jestObiektem = (w: unknown): w is Record<string, unknown> =>
  typeof w === 'object' && w !== null && !Array.isArray(w)

/** Sprawdza dane z formularza opinii; zwraca dane oczyszczone albo błędy pól po polsku. */
export function sprawdzOpinie(wejscie: unknown): WynikSprawdzenia {
  if (!jestObiektem(wejscie)) {
    return { ok: false, bledy: { ocena: 'Wybierz ocenę.', tresc: 'Napisz kilka słów o zakupie.' } }
  }
  const bledy: BledyOpinii = {}

  const { ocena } = wejscie
  const ocenaPoprawna =
    typeof ocena === 'number' &&
    Number.isInteger(ocena) &&
    ocena >= MIN_OCENA &&
    ocena <= MAKS_OCENA
  if (!ocenaPoprawna) bledy.ocena = `Wybierz ocenę od ${MIN_OCENA} do ${MAKS_OCENA} gwiazdek.`

  const tresc = typeof wejscie.tresc === 'string' ? oczyscTekst(wejscie.tresc) : ''
  const dlugosc = liczbaZnakow(tresc)
  if (dlugosc < MIN_DLUGOSC_TRESCI) bledy.tresc = 'Napisz kilka słów o zakupie.'
  else if (dlugosc > MAKS_DLUGOSC_TRESCI)
    bledy.tresc = `Opinia może mieć najwyżej ${MAKS_DLUGOSC_TRESCI} znaków (teraz ${dlugosc}).`

  const podpis = typeof wejscie.podpis === 'string' ? normalizujPodpis(wejscie.podpis) : null
  if (!podpis) bledy.podpis = 'Wpisz samo imię albo imię i pierwszą literę nazwiska, np. „Anna K.”.'

  if (Object.keys(bledy).length > 0 || !podpis || !ocenaPoprawna) return { ok: false, bledy }
  return { ok: true, dane: { ocena: ocena as number, tresc, podpis } }
}
