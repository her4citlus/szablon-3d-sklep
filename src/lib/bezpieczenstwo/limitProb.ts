/**
 * Prosty limit prób w pamięci procesu (okno stałe na klucz, np. „login:1.2.3.4”).
 *
 * Ograniczenia — świadomie przyjęte w szablonie:
 * - licznik żyje w jednym procesie Node; po restarcie się zeruje, a przy kilku instancjach
 *   (serverless, kilka kontenerów) każda liczy osobno, więc faktyczny limit mnoży się przez liczbę
 *   instancji. Na serverless (Vercel itp.) to tylko hamulec, nie ochrona — tam użyj limitu po stronie
 *   proxy/CDN albo wspólnego magazynu (Redis/Upstash) z tym samym interfejsem `sprawdzLimit`;
 * - adres klienta (`adresKlienta`):
 *   - `ZAUFANE_PROXY=0` (domyślnie) — adres z samego połączenia TCP. Next nie podaje go handlerom,
 *     więc `src/instrumentation-node.ts` dopisuje go przy każdym żądaniu do nagłówka
 *     `x-sklep-adres-polaczenia` (nadpisując wartość, którą mógłby podać klient). `X-Forwarded-For`
 *     i `X-Real-IP` są wtedy ignorowane — bez proxy podaje je klient i może je dowolnie zmieniać;
 *   - `ZAUFANE_PROXY=N` (N ≥ 1) — sklep stoi za N reverse proxy (Caddy, Nginx = 1; CDN + Nginx = 2).
 *     Bierzemy N-ty wpis od prawej z `X-Forwarded-For`, czyli adres dopisany przez nasze najdalsze
 *     proxy; wpisy po lewej podaje klient, więc ich nie używamy;
 * - mapa liczników ma twardy limit wpisów (najstarsze są usuwane), więc zalew różnymi adresami
 *   nie wyczerpie pamięci — najwyżej skróci okno najstarszym licznikom.
 */
import { liczbaZaufanychProxy } from './srodowisko.mjs'

export interface RegulaLimitu {
  /** Ile prób w oknie. */
  limit: number
  /** Długość okna w milisekundach. */
  oknoMs: number
}

const MINUTA = 60_000
const GODZINA = 60 * MINUTA
const DOBA = 24 * GODZINA

export const LIMITY = {
  zamowienie: { limit: 10, oknoMs: 10 * MINUTA },
  /** Złożone zamówienia na jeden adres e-mail (A-11). */
  zamowienieEmail: { limit: 5, oknoMs: DOBA },
  /** Złożone zamówienia z jednego adresu IP (A-11). */
  zamowienieIpDoba: { limit: 20, oknoMs: DOBA },
  logowanie: { limit: 10, oknoMs: 15 * MINUTA },
  /** Nieudane logowania na jedno konto z jednego adresu IP (A-10). */
  logowanieKontoIp: { limit: 5, oknoMs: 15 * MINUTA },
  /** Próby logowania na jedno konto ze wszystkich adresów — po przekroczeniu spowolnienie i e-mail (A-10). */
  logowanieKonto: { limit: 20, oknoMs: GODZINA },
  /** Najwyżej jeden e-mail „seria nieudanych logowań” na konto na dobę. */
  powiadomienieLogowania: { limit: 1, oknoMs: DOBA },
  /** Zmiana e-maila / hasła z podaniem obecnego hasła (A-13). */
  potwierdzenieHasla: { limit: 5, oknoMs: 15 * MINUTA },
  rejestracja: { limit: 5, oknoMs: GODZINA },
  resetHasla: { limit: 5, oknoMs: GODZINA },
  /** Nowe koszyki z jednego adresu IP (A-02). */
  koszykNowy: { limit: 20, oknoMs: GODZINA },
  /** Zmiany koszyków (dodanie, zmiana ilości, usunięcie) z jednego adresu IP (A-02). */
  koszykZmiana: { limit: 120, oknoMs: 10 * MINUTA },
  /** „Wyślij mi link do zamówienia” (A-04). */
  linkZamowieniaIp: { limit: 10, oknoMs: GODZINA },
  linkZamowieniaEmail: { limit: 3, oknoMs: GODZINA },
  /** Pobranie kopii bazy z panelu: na konto administratora (kopia obciąża dysk i procesor). */
  kopiaZapasowa: { limit: 5, oknoMs: GODZINA },
} as const satisfies Record<string, RegulaLimitu>

export type RodzajLimitu = keyof typeof LIMITY

interface Licznik {
  liczba: number
  koniecOkna: number
}

const MAKS_KLUCZY = 50_000
const liczniki = new Map<string, Licznik>()

function sprzataj(teraz: number): void {
  for (const [klucz, licznik] of liczniki) {
    if (licznik.koniecOkna <= teraz) liczniki.delete(klucz)
  }
  // Nadal za dużo (np. zalew podrobionymi adresami): usuń najstarsze wpisy (Map trzyma kolejność wstawiania).
  for (const klucz of liczniki.keys()) {
    if (liczniki.size <= MAKS_KLUCZY * 0.9) break
    liczniki.delete(klucz)
  }
}

export interface WynikLimitu {
  dozwolone: boolean
  /** Po ilu sekundach można ponowić (gdy niedozwolone). */
  ponowZaS: number
}

const kluczLicznika = (rodzaj: RodzajLimitu, kto: string): string => `${rodzaj}:${kto}`

function biezacy(klucz: string, teraz: number, regula: RegulaLimitu): Licznik {
  const obecny = liczniki.get(klucz)
  return !obecny || obecny.koniecOkna <= teraz
    ? { liczba: 0, koniecOkna: teraz + regula.oknoMs }
    : obecny
}

const ponowZa = (licznik: Licznik, teraz: number): number =>
  Math.max(1, Math.ceil((licznik.koniecOkna - teraz) / 1000))

/** Liczy próbę i odpowiada, czy mieści się w limicie. */
export function sprawdzLimit(
  rodzaj: RodzajLimitu,
  kto: string,
  teraz = Date.now(),
  regula: RegulaLimitu = LIMITY[rodzaj],
): WynikLimitu {
  if (liczniki.size >= MAKS_KLUCZY) sprzataj(teraz)
  const klucz = kluczLicznika(rodzaj, kto)
  const licznik = biezacy(klucz, teraz, regula)
  const nowy = { ...licznik, liczba: licznik.liczba + 1 }
  liczniki.set(klucz, nowy)
  return { dozwolone: nowy.liczba <= regula.limit, ponowZaS: ponowZa(nowy, teraz) }
}

/** Sprawdza bez liczenia — czy kolejna próba zmieściłaby się w limicie. */
export function czyWLimicie(
  rodzaj: RodzajLimitu,
  kto: string,
  teraz = Date.now(),
  regula: RegulaLimitu = LIMITY[rodzaj],
): WynikLimitu {
  const licznik = biezacy(kluczLicznika(rodzaj, kto), teraz, regula)
  return { dozwolone: licznik.liczba < regula.limit, ponowZaS: ponowZa(licznik, teraz) }
}

/** Cofa jedną policzoną próbę (rezerwacja, która ostatecznie nie doszła do skutku). */
export function cofnijLimit(rodzaj: RodzajLimitu, kto: string): void {
  const klucz = kluczLicznika(rodzaj, kto)
  const obecny = liczniki.get(klucz)
  if (obecny && obecny.liczba > 0) liczniki.set(klucz, { ...obecny, liczba: obecny.liczba - 1 })
}

/** Zeruje licznik (np. po udanym logowaniu). */
export function wyzerujLimit(rodzaj: RodzajLimitu, kto: string): void {
  liczniki.delete(kluczLicznika(rodzaj, kto))
}

/** Tylko do testów. */
export function wyczyscLimity(): void {
  liczniki.clear()
}

/** Nagłówek z adresem połączenia TCP, ustawiany przez `src/instrumentation-node.ts` (klient go nie poda). */
export const NAGLOWEK_ADRESU_POLACZENIA = 'x-sklep-adres-polaczenia'

const ADRES_WEWNETRZNY =
  /^(::1|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::ffff:(127|10|192\.168)\.|f[cd][0-9a-f]{2}:)/i
let ostrzezonoOProxy = false

/**
 * `ZAUFANE_PROXY=0`, a żądanie przyszło z adresu wewnętrznego z nagłówkiem `X-Forwarded-For`
 * dopisanym przed sklepem (`czyNaglowekOdProxy`) — prawie na pewno przed sklepem stoi proxy
 * i wszyscy klienci dzielą jeden limit. Jedno ostrzeżenie w logu.
 */
function ostrzezOProxy(adres: string | undefined, naglowki: Headers | undefined | null): void {
  if (ostrzezonoOProxy || !adres || !ADRES_WEWNETRZNY.test(adres) || !czyNaglowekOdProxy(naglowki))
    return
  if (process.env.NODE_ENV !== 'production') return
  ostrzezonoOProxy = true
  console.warn(
    'Uwaga: ZAUFANE_PROXY=0, a żądania przychodzą przez proxy (X-Forwarded-For z adresu wewnętrznego). ' +
      'Wszyscy klienci dzielą wtedy jeden limit prób. Ustaw ZAUFANE_PROXY=1 (docs/WDROZENIE.md).',
  )
}

const MAKS_DLUGOSC_KLUCZA = 64
// Bez `node:net`: ten moduł importuje też `src/instrumentation-node.ts` (dawniej budowany także dla edge).
const OKTET = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)'
const WZOR_IPV4 = new RegExp(`^${OKTET}(?:\\.${OKTET}){3}$`)
const WZOR_GRUPY = /^[0-9a-f]{1,4}$/i

/** Grupy 16-bitowe fragmentu IPv6 (bez „::”); ostatnia może być w zapisie IPv4. `null` — błąd. */
function grupyFragmentu(fragment: string, ostatni: boolean): number[] | null {
  if (fragment === '') return []
  const wpisy = fragment.split(':')
  const grupy: number[] = []
  for (const [i, wpis] of wpisy.entries()) {
    if (ostatni && i === wpisy.length - 1 && WZOR_IPV4.test(wpis)) {
      const [a = 0, b = 0, c = 0, d = 0] = wpis.split('.').map(Number)
      grupy.push((a << 8) | b, (c << 8) | d)
    } else if (WZOR_GRUPY.test(wpis)) {
      grupy.push(parseInt(wpis, 16))
    } else {
      return null
    }
  }
  return grupy
}

/** Osiem 16-bitowych grup poprawnego adresu IPv6 (bez strefy i nawiasów) albo `null`. */
function grupyIPv6(adres: string): number[] | null {
  if (!adres.includes(':')) return null
  const polowy = adres.split('::')
  if (polowy.length > 2) return null
  const [lewa = '', prawa] = polowy
  if (prawa === undefined) {
    const grupy = grupyFragmentu(lewa, true)
    return grupy?.length === 8 ? grupy : null
  }
  const poczatek = grupyFragmentu(lewa, false)
  const koniec = grupyFragmentu(prawa, true)
  if (!poczatek || !koniec || poczatek.length + koniec.length > 7) return null
  return [...poczatek, ...Array<number>(8 - poczatek.length - koniec.length).fill(0), ...koniec]
}

/**
 * Klucz limitu prób dla adresu. Dostawcy dają klientowi zwykle całą sieć
 * IPv6 /64 (2^64 adresów), więc pełny adres jako klucz pozwalałby obejść każdy limit. Dlatego:
 * - IPv6 → prefiks /64 w jednym zapisie (`2001:db8:1:2::/64`) bez względu na skróty `::`,
 *   zera wiodące, wielkość liter, strefę (`%eth0`) i nawiasy (`[…]`, `[…]:port`);
 * - IPv4 w zapisie IPv6 (`::ffff:192.0.2.1`, tak Node podaje adres gniazda IPv6) → zwykłe IPv4;
 * - IPv4 (także z portem `:1234`) → sam adres;
 * - cokolwiek innego → bez zmian (obcięte), bo to nie adres, tylko np. „nieznany”.
 * Skutek uboczny: klienci jednej sieci /64 (np. biuro za jednym routerem) dzielą limit — jak przy NAT IPv4.
 */
export function kluczAdresu(surowy: string): string {
  const adres = adresKanoniczny(surowy)
  if (adres.rodzaj === 'ipv4') return adres.ipv4
  if (adres.rodzaj === 'inny') return adres.tekst.slice(0, MAKS_DLUGOSC_KLUCZA)
  return `${adres.grupy
    .slice(0, 4)
    .map((g) => g.toString(16))
    .join(':')}::/64`
}

type AdresKanoniczny =
  | { rodzaj: 'ipv4'; ipv4: string }
  | { rodzaj: 'ipv6'; grupy: number[] }
  | { rodzaj: 'inny'; tekst: string }

/**
 * Adres w jednym zapisie: bez nawiasów, portu i strefy; IPv4 w zapisie IPv6 (`::ffff:…`) jako IPv4,
 * IPv6 jako osiem grup. Cokolwiek innego — tekst bez zmian (np. „nieznany”).
 */
function adresKanoniczny(surowy: string): AdresKanoniczny {
  let adres = surowy.trim()
  const wNawiasach = /^\[([^\]]+)\](?::\d+)?$/.exec(adres)
  if (wNawiasach?.[1]) adres = wNawiasach[1]
  const zPortem = /^(\d+\.\d+\.\d+\.\d+):\d+$/.exec(adres)
  if (zPortem?.[1]) adres = zPortem[1]
  if (WZOR_IPV4.test(adres)) return { rodzaj: 'ipv4', ipv4: adres }
  const grupy = grupyIPv6(adres.replace(/%.*$/, ''))
  if (!grupy) return { rodzaj: 'inny', tekst: adres }
  const [g0, g1, g2, g3, g4, g5, g6 = 0, g7 = 0] = grupy
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff) {
    return { rodzaj: 'ipv4', ipv4: [g6 >> 8, g6 & 0xff, g7 >> 8, g7 & 0xff].join('.') }
  }
  return { rodzaj: 'ipv6', grupy }
}

/** Czy dwa zapisy oznaczają dokładnie ten sam adres (pełny adres, nie sieć /64). */
function tenSamAdres(a: string, b: string): boolean {
  const pierwszy = adresKanoniczny(a)
  const drugi = adresKanoniczny(b)
  if (pierwszy.rodzaj === 'ipv4' && drugi.rodzaj === 'ipv4') return pierwszy.ipv4 === drugi.ipv4
  if (pierwszy.rodzaj === 'ipv6' && drugi.rodzaj === 'ipv6') {
    return pierwszy.grupy.every((grupa, i) => grupa === drugi.grupy[i])
  }
  return a.trim() === b.trim()
}

/**
 * Czy `X-Forwarded-For` dopisał ktoś przed sklepem (proxy), a nie sam Next. Next uzupełnia brakujący
 * nagłówek adresem gniazda (`next/dist/server/base-server.js`, `??=`), więc bez proxy nagłówek ma
 * jeden wpis równy adresowi połączenia. Proxy, które jest, dopisuje adres klienta — inny niż własny.
 * Brak adresu połączenia (np. serverless) — nie da się sprawdzić, więc traktujemy nagłówek jak od proxy.
 */
export function czyNaglowekOdProxy(naglowki: Headers | undefined | null): boolean {
  const przekazany = naglowki?.get('x-forwarded-for')?.trim()
  if (!przekazany) return false
  const polaczenie = naglowki?.get(NAGLOWEK_ADRESU_POLACZENIA)?.trim()
  if (!polaczenie) return true
  const wpisy = przekazany
    .split(',')
    .map((w) => w.trim())
    .filter(Boolean)
  return wpisy.length !== 1 || !tenSamAdres(wpisy[0] ?? '', polaczenie)
}

/**
 * Adres klienta do limitów prób; „nieznany”, gdy go brak (wtedy wszyscy dzielą jeden licznik).
 * `ZAUFANE_PROXY=0`: adres połączenia. `ZAUFANE_PROXY=N`: N-ty wpis od prawej z `X-Forwarded-For`.
 * Zwraca klucz z `kluczAdresu` (dla IPv6 — sieć /64), nie surowy adres.
 */
export function adresKlienta(naglowki: Headers | undefined | null): string {
  const n = liczbaZaufanychProxy()
  let adres: string | undefined
  if (n === 0) {
    adres = naglowki?.get(NAGLOWEK_ADRESU_POLACZENIA)?.trim()
    ostrzezOProxy(adres, naglowki)
  } else {
    const wpisy = (naglowki?.get('x-forwarded-for') ?? '')
      .split(',')
      .map((w) => w.trim())
      .filter(Boolean)
    // Mniej wpisów niż proxy = żądanie nie przeszło przez wszystkie nasze proxy; bierzemy najbliższy
    // nam wpis od lewej z tych, które są (dopisał go już któryś z naszych pośredników).
    adres = wpisy.length > 0 ? wpisy[Math.max(0, wpisy.length - n)] : undefined
  }
  return adres ? kluczAdresu(adres) : 'nieznany'
}

/** Adres e-mail jako klucz limitu (małe litery, bez spacji). */
export const kluczEmail = (email: unknown): string =>
  typeof email === 'string' ? email.trim().toLowerCase().slice(0, 254) : ''

export const KOMUNIKAT_LIMITU = 'Zbyt wiele prób. Odczekaj chwilę i spróbuj ponownie.'
