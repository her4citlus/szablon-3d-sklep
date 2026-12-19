/**
 * Reguły konfiguracji środowiska — jedno źródło prawdy dla aplikacji i narzędzia
 * `narzedzia/sprawdz-wdrozenie.mjs`. Zwykły JavaScript (bez importów), żeby dało się go użyć zarówno
 * w kodzie Next/Payload, jak i w czystym Node bez kompilacji.
 *
 * - `adresSklepu()` — adres sklepu dla linków w e-mailach, CORS i CSRF (wcześniej były dwa różne
 *   domyślne porty: 3000 w getURL.ts i 3210 w konfiguracji);
 * - `bledyStartuProdukcji()` — twarde warunki, które w produkcji zatrzymują start aplikacji
 *   (sekrety, adres sklepu, dostawca testowy, jawne ZAUFANE_PROXY przy publicznym https);
 * - `sprawdzSrodowisko()` — pełna lista „dobrze / do poprawy” dla narzędzia sprawdzającego wdrożenie;
 *   pojedyncze sprawdzenia (`sprawdzSekret`, `sprawdzAdres`, `sprawdzProxy`, `sprawdzStripe`) czyta
 *   też lista kontrolna panelu, żeby oba miejsca oceniały konfigurację tak samo.
 * Wartości sekretów nigdy nie trafiają do komunikatów — tylko ich długość.
 */

/** @typedef {Record<string, string | undefined>} Srodowisko */
/** @typedef {{ poziom: 'dobrze' | 'ostrzezenie' | 'blad', temat: string, komunikat: string }} WynikSprawdzenia */

export const MIN_DLUGOSC_SEKRETU = 32
export const DOMYSLNY_ADRES_SKLEPU = 'http://localhost:3210'
export const POLECENIE_SEKRETU =
  "node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\""

const ADRESY_PETLI = new Set(['localhost', '127.0.0.1', '[::1]', '::1', '0.0.0.0'])

/** @param {string | undefined} w */
const tekst = (w) => (typeof w === 'string' ? w.trim() : '')

/** @param {Srodowisko} [env] */
export function czyProdukcja(env = process.env) {
  return env.NODE_ENV === 'production'
}

/** Faza `next build` — sprawdzenia startu wtedy nie obowiązują (build nie jest startem serwera). */
/** @param {Srodowisko} [env] */
export function czyFazaBudowania(env = process.env) {
  return env.NEXT_PHASE === 'phase-production-build'
}

/**
 * Adres sklepu bez ukośnika na końcu. Kolejność: NEXT_PUBLIC_SERVER_URL, adres produkcyjny Vercela,
 * domyślnie http://localhost:3210.
 * @param {Srodowisko} [env]
 */
export function adresSklepu(env = process.env) {
  const jawny = tekst(env.NEXT_PUBLIC_SERVER_URL)
  if (jawny) return jawny.replace(/\/+$/, '')
  const vercel = tekst(env.VERCEL_PROJECT_PRODUCTION_URL)
  if (vercel) return `https://${vercel}`.replace(/\/+$/, '')
  return DOMYSLNY_ADRES_SKLEPU
}

/**
 * Dostawca płatności `testowy` (udawana bramka) działa tylko przy NODE_ENV równym dokładnie
 * `development` albo `test` ORAZ jawnie włączonej fladze `PLATNOSCI_TESTOWE=1`.
 * @param {Srodowisko} [env]
 */
export function czyDostawcaTestowyDozwolony(env = process.env) {
  const tryb = env.NODE_ENV
  return (tryb === 'development' || tryb === 'test') && tekst(env.PLATNOSCI_TESTOWE) === '1'
}

/** @param {string} adres */
function hostAdresu(adres) {
  try {
    return new URL(adres).hostname.toLowerCase()
  } catch {
    return null
  }
}

/** @param {string} adres */
export function czyAdresLokalny(adres) {
  const host = hostAdresu(adres)
  return host !== null && (ADRESY_PETLI.has(host) || host.startsWith('127.'))
}

/**
 * @param {Srodowisko} env
 * @param {string} nazwa
 * @param {boolean} wymagany
 * @returns {WynikSprawdzenia}
 */
export function sprawdzSekret(env, nazwa, wymagany) {
  const dlugosc = tekst(env[nazwa]).length
  if (dlugosc === 0) {
    return wymagany
      ? {
          poziom: 'blad',
          temat: nazwa,
          komunikat: `${nazwa} jest pusty. Wygeneruj: ${POLECENIE_SEKRETU}`,
        }
      : { poziom: 'dobrze', temat: nazwa, komunikat: `${nazwa} pusty — funkcja wyłączona.` }
  }
  if (dlugosc < MIN_DLUGOSC_SEKRETU) {
    return {
      poziom: 'blad',
      temat: nazwa,
      komunikat: `${nazwa} ma ${dlugosc} znaków, potrzeba co najmniej ${MIN_DLUGOSC_SEKRETU}. Wygeneruj nowy: ${POLECENIE_SEKRETU}`,
    }
  }
  return { poziom: 'dobrze', temat: nazwa, komunikat: `${nazwa} ustawiony (${dlugosc} znaków).` }
}

/**
 * @param {Srodowisko} env
 * @returns {WynikSprawdzenia}
 */
export function sprawdzAdres(env) {
  const jawny = tekst(env.NEXT_PUBLIC_SERVER_URL)
  const adres = adresSklepu(env)
  if (!jawny && !tekst(env.VERCEL_PROJECT_PRODUCTION_URL)) {
    return {
      poziom: 'blad',
      temat: 'NEXT_PUBLIC_SERVER_URL',
      komunikat:
        'Brak NEXT_PUBLIC_SERVER_URL — wpisz publiczny adres sklepu, np. https://sklep.example.pl',
    }
  }
  if (hostAdresu(adres) === null) {
    return {
      poziom: 'blad',
      temat: 'NEXT_PUBLIC_SERVER_URL',
      komunikat: `To nie jest poprawny adres: ${adres}`,
    }
  }
  const lokalnyDozwolony = tekst(env.PROBA_PRODUKCJI_LOKALNIE) === '1'
  if (czyAdresLokalny(adres) && !lokalnyDozwolony) {
    return {
      poziom: 'blad',
      temat: 'NEXT_PUBLIC_SERVER_URL',
      komunikat: `Adres sklepu wskazuje na ten komputer (${adres}). Linki w e-mailach nie zadziałają u klientów — wpisz publiczny adres https://…`,
    }
  }
  if (!adres.startsWith('https://') && !(lokalnyDozwolony && czyAdresLokalny(adres))) {
    return {
      poziom: 'blad',
      temat: 'NEXT_PUBLIC_SERVER_URL',
      komunikat: `Adres sklepu musi zaczynać się od https:// (jest: ${adres}). Bez HTTPS hasła i ciasteczka sesji idą otwartym tekstem.`,
    }
  }
  if (lokalnyDozwolony && czyAdresLokalny(adres)) {
    return {
      poziom: 'ostrzezenie',
      temat: 'NEXT_PUBLIC_SERVER_URL',
      komunikat: `Próba produkcji na tym komputerze (PROBA_PRODUKCJI_LOKALNIE=1, ${adres}). Na serwerze usuń tę flagę.`,
    }
  }
  return { poziom: 'dobrze', temat: 'NEXT_PUBLIC_SERVER_URL', komunikat: `Adres sklepu: ${adres}` }
}

/**
 * @param {Srodowisko} env
 * @returns {WynikSprawdzenia}
 */
function sprawdzDostawceTestowego(env) {
  if (tekst(env.PLATNOSCI_TESTOWE) === '1') {
    return {
      poziom: 'blad',
      temat: 'PLATNOSCI_TESTOWE',
      komunikat:
        'Włączony dostawca testowy (PLATNOSCI_TESTOWE=1). Na serwerze usuń tę linię z .env.',
    }
  }
  return { poziom: 'dobrze', temat: 'PLATNOSCI_TESTOWE', komunikat: 'Dostawca testowy wyłączony.' }
}

/**
 * Twarde warunki startu w produkcji. Pusta lista = można startować.
 * @param {Srodowisko} [env]
 * @returns {string[]}
 */
export function bledyStartuProdukcji(env = process.env) {
  const wyniki = [
    sprawdzSekret(env, 'PAYLOAD_SECRET', true),
    sprawdzAdres(env),
    sprawdzDostawceTestowego(env),
    sprawdzProxy(env),
  ]
  return wyniki.filter((w) => w.poziom === 'blad').map((w) => w.komunikat)
}

/**
 * Rzuca czytelnym błędem, gdy w produkcji (poza `next build`) nie są spełnione twarde warunki.
 * @param {Srodowisko} [env]
 */
export function wymagajBezpiecznegoSrodowiska(env = process.env) {
  if (!czyProdukcja(env) || czyFazaBudowania(env)) return
  const bledy = bledyStartuProdukcji(env)
  if (bledy.length === 0) return
  throw new Error(
    [
      'Sklep nie wystartuje — popraw konfigurację w pliku .env:',
      ...bledy.map((b) => `  - ${b}`),
      'Pełna lista kontrolna: pnpm sprawdz-wdrozenie (docs/WDROZENIE.md).',
    ].join('\n'),
  )
}

/**
 * Liczba zaufanych reverse proxy (`ZAUFANE_PROXY`): domyślnie 0. Wartość niepoprawna = 0.
 * @param {Srodowisko} [env]
 */
export function liczbaZaufanychProxy(env = process.env) {
  const surowa = tekst(env.ZAUFANE_PROXY)
  if (surowa === '') return 0
  const wartosc = Number(surowa)
  return Number.isInteger(wartosc) && wartosc >= 0 && wartosc <= 5 ? wartosc : 0
}

/**
 * @param {Srodowisko} env
 * @returns {WynikSprawdzenia}
 */
export function sprawdzProxy(env) {
  const surowa = tekst(env.ZAUFANE_PROXY)
  if (surowa !== '' && !/^[0-5]$/.test(surowa)) {
    return {
      poziom: 'blad',
      temat: 'ZAUFANE_PROXY',
      komunikat: `ZAUFANE_PROXY musi być liczbą 0–5 (jest: ${surowa}).`,
    }
  }
  const n = liczbaZaufanychProxy(env)
  const publicznyHttps =
    adresSklepu(env).startsWith('https://') && !czyAdresLokalny(adresSklepu(env))
  if (surowa === '' && publicznyHttps) {
    // Bez jawnej decyzji: za Caddy/Nginx wszyscy klienci mieliby jeden adres (adres proxy), więc
    // limit prób logowania blokowałby cały sklep naraz. Start zatrzymuje `bledyStartuProdukcji`.
    return {
      poziom: 'blad',
      temat: 'ZAUFANE_PROXY',
      komunikat:
        'Brak ZAUFANE_PROXY, a sklep działa pod publicznym https://. Ustaw ZAUFANE_PROXY=1, gdy przed sklepem stoi reverse proxy (Caddy, Nginx, Cloudflare Tunnel, Vercel), albo ZAUFANE_PROXY=0, gdy sklep sam przyjmuje połączenia od klientów.',
    }
  }
  if (n === 0 && publicznyHttps) {
    return {
      poziom: 'ostrzezenie',
      temat: 'ZAUFANE_PROXY',
      komunikat:
        'ZAUFANE_PROXY=0, a sklep działa pod https:// — HTTPS zwykle zapewnia reverse proxy (Caddy, Nginx). Wtedy ustaw ZAUFANE_PROXY=1, inaczej wszyscy klienci dzielą jeden limit prób.',
    }
  }
  if (n > 2) {
    return {
      poziom: 'ostrzezenie',
      temat: 'ZAUFANE_PROXY',
      komunikat: `ZAUFANE_PROXY=${n} — rzadko potrzeba więcej niż 2. Sprawdź, ile pośredników naprawdę stoi przed sklepem.`,
    }
  }
  return { poziom: 'dobrze', temat: 'ZAUFANE_PROXY', komunikat: `ZAUFANE_PROXY=${n}.` }
}

/**
 * @param {Srodowisko} env
 * @returns {WynikSprawdzenia[]}
 */
function sprawdzPoczte(env) {
  if (!tekst(env.SMTP_HOST)) {
    return [
      {
        poziom: 'ostrzezenie',
        temat: 'SMTP',
        komunikat:
          'Brak SMTP_HOST — e-maile (potwierdzenia zamówień, reset hasła) trafiają tylko do logu serwera.',
      },
    ]
  }
  const wyniki = /** @type {WynikSprawdzenia[]} */ ([
    { poziom: 'dobrze', temat: 'SMTP', komunikat: 'Poczta: SMTP skonfigurowany.' },
  ])
  if (!tekst(env.SMTP_FROM)) {
    wyniki.push({
      poziom: 'ostrzezenie',
      temat: 'SMTP_FROM',
      komunikat:
        'Brak SMTP_FROM — nadawcą będzie sklep@localhost, wiele skrzynek odrzuci takie wiadomości.',
    })
  }
  return wyniki
}

/**
 * @param {Srodowisko} env
 * @returns {WynikSprawdzenia[]}
 */
export function sprawdzStripe(env) {
  const klucz = tekst(env.STRIPE_SECRET_KEY)
  const webhook = tekst(env.STRIPE_WEBHOOK_SECRET)
  if (!klucz && !webhook)
    return [{ poziom: 'dobrze', temat: 'Stripe', komunikat: 'Stripe wyłączony.' }]
  if (klucz && !webhook) {
    return [
      {
        poziom: 'blad',
        temat: 'Stripe',
        komunikat:
          'STRIPE_SECRET_KEY bez STRIPE_WEBHOOK_SECRET — płatności nie zostaną potwierdzone. Dodaj sekret webhooka z panelu Stripe.',
      },
    ]
  }
  if (!klucz) {
    return [
      {
        poziom: 'ostrzezenie',
        temat: 'Stripe',
        komunikat: 'STRIPE_WEBHOOK_SECRET bez STRIPE_SECRET_KEY — Stripe pozostaje wyłączony.',
      },
    ]
  }
  if (klucz.startsWith('sk_test_')) {
    return [
      {
        poziom: 'ostrzezenie',
        temat: 'Stripe',
        komunikat: 'Klucz Stripe jest testowy (sk_test_) — pieniądze nie będą pobierane.',
      },
    ]
  }
  return [
    { poziom: 'dobrze', temat: 'Stripe', komunikat: 'Stripe: klucz i sekret webhooka ustawione.' },
  ]
}

/**
 * @param {Srodowisko} env
 * @returns {WynikSprawdzenia}
 */
function sprawdzNodeEnv(env) {
  const tryb = tekst(env.NODE_ENV)
  if (tryb && tryb !== 'production') {
    return {
      poziom: 'blad',
      temat: 'NODE_ENV',
      komunikat: `NODE_ENV=${tryb}. Na serwerze usuń tę zmienną albo ustaw production (pnpm start robi to sam).`,
    }
  }
  return {
    poziom: 'dobrze',
    temat: 'NODE_ENV',
    komunikat: 'NODE_ENV: production (ustawia pnpm start).',
  }
}

/**
 * @param {Srodowisko} env
 * @returns {WynikSprawdzenia}
 */
function sprawdzBaze(env) {
  const url = tekst(env.DATABASE_URL) || 'file:./dane/sklep.db'
  if (!url.startsWith('file:')) {
    return { poziom: 'dobrze', temat: 'Baza', komunikat: 'Baza poza plikiem lokalnym.' }
  }
  const naVercelu = Boolean(tekst(env.VERCEL))
  return {
    poziom: 'ostrzezenie',
    temat: 'Baza',
    komunikat: naVercelu
      ? `Baza SQLite (${url}) na Vercelu — dysk jest nietrwały, dane znikną przy każdym wdrożeniu. Użyj serwera z trwałym dyskiem.`
      : `Baza SQLite w pliku (${url}). Upewnij się, że katalog leży na trwałym dysku (nie w kontenerze bez wolumenu, nie na Vercelu) i rób kopie: pnpm backup.`,
  }
}

/**
 * Pełna lista kontrolna wdrożenia (zakłada produkcję).
 * @param {Srodowisko} [env]
 * @returns {WynikSprawdzenia[]}
 */
export function sprawdzSrodowisko(env = process.env) {
  const wyniki = [
    sprawdzNodeEnv(env),
    sprawdzSekret(env, 'PAYLOAD_SECRET', true),
    sprawdzAdres(env),
    sprawdzDostawceTestowego(env),
    sprawdzProxy(env),
    ...sprawdzPoczte(env),
    ...sprawdzStripe(env),
    sprawdzBaze(env),
  ]
  for (const nazwa of ZMIENNE_HASLA_Z_INSTALACJI) {
    if (!tekst(env[nazwa])) continue
    wyniki.push({
      poziom: 'ostrzezenie',
      temat: nazwa,
      komunikat: `W .env zostało hasło administratora z instalacji. Zmień hasło w panelu i usuń ${nazwa} z .env.`,
    })
  }
  return wyniki
}

/**
 * Zmienne, z których `pnpm seed` (SEED_ADMIN_PASSWORD) i `pnpm admin:utworz` (ADMIN_HASLO, potem
 * SEED_ADMIN_PASSWORD) biorą hasło pierwszego administratora. Ostrzeżenia sprawdzają obie.
 */
export const ZMIENNE_HASLA_Z_INSTALACJI = /** @type {const} */ ([
  'SEED_ADMIN_PASSWORD',
  'ADMIN_HASLO',
])

/**
 * Niepuste hasła z instalacji obecne w środowisku (bez powtórzeń).
 * @param {Srodowisko} [env]
 * @returns {string[]}
 */
export function haslaZInstalacji(env = process.env) {
  const hasla = ZMIENNE_HASLA_Z_INSTALACJI.map((nazwa) => env[nazwa] ?? '').filter((h) => tekst(h))
  return [...new Set(hasla)]
}
