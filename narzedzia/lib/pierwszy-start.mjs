// Czyste części kreatora `pnpm pierwszy-start` (narzedzia/pierwszy-start.mjs): sprawdzenie wersji Node,
// treść nowego pliku .env, odczyt .env, plan kroków i teksty dla użytkownika. Bez dostępu do dysku
// i bez uruchamiania poleceń, więc da się je sprawdzić testami (tests/int/instalacja).
import { MIN_DLUGOSC_SEKRETU } from '../../src/lib/bezpieczenstwo/srodowisko.mjs'

/** Takie samo minimum jak w `pnpm admin:utworz` (src/lib/bezpieczenstwo/hasla.ts). */
export const MIN_DLUGOSC_HASLA_ADMINISTRATORA = 12
export const MAKS_DLUGOSC_HASLA = 256

/**
 * Zmienne z .env.example, w które kreator wpisuje losowy sekret (tylko gdy są puste we wzorze).
 * PAYLOAD_SECRET jest obowiązkowy. PLATNOSCI_TESTOWE_SEKRET sam niczego nie włącza (potrzebna też
 * flaga PLATNOSCI_TESTOWE=1), ale dzięki niemu próba płatności na komputerze to jedna zmiana w .env.
 */
export const ZMIENNE_Z_SEKRETEM = /** @type {const} */ ([
  'PAYLOAD_SECRET',
  'PLATNOSCI_TESTOWE_SEKRET',
])

/** Kroki kreatora w kolejności. */
export const KROKI = /** @type {const} */ ([
  'biblioteki',
  'env',
  'baza',
  'administrator',
  'dane-pokazowe',
])

/** @param {string} wersja np. `v22.24.0` albo `22.24.0` */
function liczbyWersji(wersja) {
  const [glowna = 0, poboczna = 0, poprawka = 0] = wersja
    .replace(/^v/, '')
    .split('.')
    .map((c) => Number.parseInt(c, 10) || 0)
  return [glowna, poboczna, poprawka]
}

/** @param {number[]} a @param {number[]} b */
function porownaj(a, b) {
  for (let i = 0; i < 3; i += 1) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0) ? -1 : 1
  }
  return 0
}

/**
 * Czy wersja mieści się w zakresie z `engines.node` (obsługuje `^x.y.z`, `>=x.y.z` i `||`).
 * @param {string} wersja
 * @param {string} zakres
 */
export function wersjaWZakresie(wersja, zakres) {
  const w = liczbyWersji(wersja)
  return zakres
    .split('||')
    .map((c) => c.trim())
    .some((warunek) => {
      if (warunek.startsWith('^')) {
        const min = liczbyWersji(warunek.slice(1))
        return w[0] === min[0] && porownaj(w, min) >= 0
      }
      if (warunek.startsWith('>=')) return porownaj(w, liczbyWersji(warunek.slice(2))) >= 0
      return false
    })
}

/**
 * Ocena wersji Node, która uruchomiła kreator.
 * - poniżej 22: błąd (pnpm i sklep nie zadziałają);
 * - 22 lub nowsza, ale poza `engines.node`: ostrzeżenie. Polecenia sklepu i tak biegną na Node
 *   z pakietu `node` w zależnościach (wersja z package.json), więc to nie blokuje pracy.
 * @param {string} wersja
 * @param {string} zakres
 * @returns {{ poziom: 'dobrze' | 'ostrzezenie' | 'blad', komunikat: string }}
 */
export function ocenWersjeNode(wersja, zakres) {
  const [glowna] = liczbyWersji(wersja)
  if (glowna < 22) {
    return {
      poziom: 'blad',
      komunikat: `Masz Node.js ${wersja}. Sklep potrzebuje wersji 22 lub 24 (LTS). Zainstaluj ją ze strony nodejs.org i uruchom kreator ponownie.`,
    }
  }
  if (!wersjaWZakresie(wersja, zakres)) {
    return {
      poziom: 'ostrzezenie',
      komunikat: `Node.js ${wersja} jest starszy niż zalecany (${zakres}). Kreator pójdzie dalej: polecenia sklepu używają Node z zależności projektu. Przy okazji zaktualizuj Node.js ze strony nodejs.org.`,
    }
  }
  return { poziom: 'dobrze', komunikat: `Node.js ${wersja}.` }
}

/**
 * Prosty odczyt pliku .env: `KLUCZ=wartość`, komentarze `#`, cudzysłowy wokół wartości.
 * @param {string} tekst
 * @returns {Record<string, string>}
 */
export function wczytajEnv(tekst) {
  /** @type {Record<string, string>} */
  const wynik = {}
  for (const wiersz of tekst.split(/\r?\n/)) {
    const dopasowanie = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(wiersz)
    if (!dopasowanie) continue
    let wartosc = (dopasowanie[2] ?? '').trim()
    const cudzyslow = /^(["'])(.*)\1$/.exec(wartosc)
    if (cudzyslow) wartosc = cudzyslow[2] ?? ''
    wynik[dopasowanie[1] ?? ''] = wartosc
  }
  return wynik
}

/**
 * Treść nowego pliku .env: wzór z .env.example z wpisanymi sekretami (tylko w puste wiersze wzoru)
 * i opcjonalnie innym adresem sklepu. Hasła administratora tu nie ma i nigdy nie trafia do pliku.
 * @param {string} wzor treść .env.example
 * @param {{ sekrety: Record<string, string>, adres?: string }} opcje
 */
export function trescNowegoEnv(wzor, { sekrety, adres }) {
  let tresc = wzor
  for (const nazwa of ZMIENNE_Z_SEKRETEM) {
    const sekret = sekrety[nazwa]
    if (!sekret) continue
    const wiersz = new RegExp(`^${nazwa}=[ \\t]*$`, 'm')
    if (!wiersz.test(tresc)) {
      throw new Error(`We wzorze .env.example brakuje pustego wiersza ${nazwa}=.`)
    }
    tresc = tresc.replace(wiersz, `${nazwa}=${sekret}`)
  }
  if (adres) {
    const wiersz = /^NEXT_PUBLIC_SERVER_URL=.*$/m
    if (!wiersz.test(tresc))
      throw new Error('We wzorze .env.example brakuje NEXT_PUBLIC_SERVER_URL.')
    tresc = tresc.replace(wiersz, `NEXT_PUBLIC_SERVER_URL=${adres.replace(/\/+$/, '')}`)
  }
  return tresc
}

/**
 * Problemy istniejącego pliku .env, które zatrzymują kreator (pliku nie zmieniamy).
 * @param {Record<string, string>} env
 * @returns {string[]}
 */
export function problemyIstniejacegoEnv(env) {
  const problemy = []
  const sekret = (env.PAYLOAD_SECRET ?? '').trim()
  if (sekret.length < MIN_DLUGOSC_SEKRETU) {
    problemy.push(
      sekret
        ? `PAYLOAD_SECRET w .env jest za krótki (${sekret.length} znaków, potrzeba ${MIN_DLUGOSC_SEKRETU}).`
        : 'PAYLOAD_SECRET w .env jest pusty.',
    )
  }
  return problemy
}

/**
 * Wstępne sprawdzenie danych administratora przed uruchomieniem `pnpm admin:utworz`
 * (pełną politykę haseł, z listą popularnych haseł, sprawdza samo polecenie).
 * @param {string} email
 * @param {string} haslo
 * @returns {string | null} komunikat błędu albo null
 */
export function bladDanychAdministratora(email, haslo) {
  const adres = email.trim()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adres)) return 'Podaj poprawny adres e-mail.'
  const znaki = [...haslo].length
  if (znaki < MIN_DLUGOSC_HASLA_ADMINISTRATORA) {
    return `Hasło musi mieć co najmniej ${MIN_DLUGOSC_HASLA_ADMINISTRATORA} znaków.`
  }
  if (znaki > MAKS_DLUGOSC_HASLA) return `Hasło może mieć najwyżej ${MAKS_DLUGOSC_HASLA} znaków.`
  if (haslo.trim() !== haslo) return 'Hasło nie może zaczynać się ani kończyć spacją.'
  const wHasle = haslo.toLowerCase()
  if (wHasle === adres.toLowerCase() || wHasle === adres.toLowerCase().split('@')[0]) {
    return 'Hasło nie może być takie samo jak adres e-mail.'
  }
  return null
}

/**
 * Odpowiedź „tak/nie” (pusta = wartość domyślna).
 * @param {string} odpowiedz
 * @param {boolean} domyslnie
 */
export function czyTak(odpowiedz, domyslnie) {
  const o = odpowiedz.trim().toLowerCase()
  if (!o) return domyslnie
  return ['t', 'tak', 'y', 'yes', '1'].includes(o)
}

/**
 * Które kroki są jeszcze do zrobienia. `baza` jest zawsze: `pnpm aktualizuj` tworzy brakującą
 * bazę albo tylko potwierdza, że schemat jest zgodny (niczego nie psuje przy powtórce).
 * `stanBazy` jest znany dopiero po kroku `baza`; wcześniej kroki administratora i danych zostają.
 * @param {{ saBiblioteki: boolean, jestEnv: boolean, stanBazy?: { administratorzy: number, produkty: number } }} stan
 * @returns {Array<typeof KROKI[number]>}
 */
export function krokiDoZrobienia({ saBiblioteki, jestEnv, stanBazy }) {
  return KROKI.filter((krok) => {
    if (krok === 'biblioteki') return !saBiblioteki
    if (krok === 'env') return !jestEnv
    if (krok === 'baza') return true
    if (!stanBazy) return true
    if (krok === 'administrator') return stanBazy.administratorzy === 0
    return stanBazy.produkty === 0
  })
}

/**
 * Wiersz `STAN_INSTALACJI {…}` z wyjścia `src/seed/stan.ts`.
 * @param {string} wyjscie
 * @returns {{ administratorzy: number, produkty: number } | null}
 */
export function odczytajStan(wyjscie) {
  const wiersz = wyjscie.split(/\r?\n/).find((w) => w.startsWith('STAN_INSTALACJI '))
  if (!wiersz) return null
  try {
    const dane = JSON.parse(wiersz.slice('STAN_INSTALACJI '.length))
    const liczba = (/** @type {unknown} */ w) =>
      Number.isInteger(w) && Number(w) >= 0 ? Number(w) : null
    const administratorzy = liczba(dane.administratorzy)
    const produkty = liczba(dane.produkty)
    if (administratorzy === null || produkty === null) return null
    return { administratorzy, produkty }
  } catch {
    return null
  }
}

/**
 * Tekst na koniec kreatora.
 * @param {{ adres: string }} opcje adres sklepu z .env (NEXT_PUBLIC_SERVER_URL)
 */
export function podsumowanie({ adres }) {
  const port = (() => {
    try {
      return new URL(adres).port || '3210'
    } catch {
      return '3210'
    }
  })()
  const polecenieDev = port === '3210' ? 'corepack pnpm dev' : `corepack pnpm dev -p ${port}`
  return [
    'Gotowe. Co dalej:',
    '',
    `1. Uruchom sklep:   ${polecenieDev}`,
    '   (okna nie zamykaj, dopóki pracujesz ze sklepem; zatrzymujesz Ctrl+C)',
    `2. Sklep:           ${adres}`,
    `   Panel:           ${adres}/admin  (zaloguj się adresem e-mail i hasłem z kreatora)`,
    '   Otwieraj dokładnie ten adres (z „localhost”, nie 127.0.0.1), inaczej logowanie nie zadziała.',
    '',
    'Zanim wpuścisz klientów (pełna lista jest na pulpicie panelu):',
    '- dane sprzedawcy i e-mail kontaktowy: Ustawienia sklepu, zakładki Sprzedawca i Sklep;',
    '- dane do przelewu albo płatność online: Ustawienia sklepu, zakładka Płatności;',
    '- sposoby dostawy i ceny: Ustawienia → Dostawy;',
    '- regulamin i polityka prywatności: przeczytaj i wpisz datę obowiązywania;',
    '- produkty pokazowe: zamień na swoje (docs/PIERWSZE-KROKI.md);',
    '- na serwerze: adres https://, poczta (SMTP_*), kopie zapasowe (docs/WDROZENIE.md).',
  ].join('\n')
}
