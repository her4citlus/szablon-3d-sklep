/**
 * Część startowa tylko dla Node: ładuje ją `src/instrumentation.ts`, gdy `NEXT_RUNTIME === 'nodejs'`.
 * Osobny plik, bo Next buduje `instrumentation.ts` także dla edge, a Payload (porządki okresowe) tam się
 * nie kompiluje. Uruchamiane raz przy starcie serwera Next, przed obsługą żądań.
 *
 * 1. W produkcji sprawdza twarde warunki konfiguracji (sekrety, adres sklepu, dostawca testowy) i przy
 *    błędzie kończy proces z czytelnym komunikatem — zamiast startować sklep z dziurą
 *    (`src/lib/bezpieczenstwo/srodowisko.mjs`, pełna lista: `pnpm sprawdz-wdrozenie`). Tak samo
 *    kończy start, gdy baza ma zaległe migracje (punkt 4 niżej, `pnpm aktualizuj`).
 * 2. Dopisuje do każdego żądania nagłówek z adresem połączenia TCP (`x-sklep-adres-polaczenia`).
 *    Next nie przekazuje adresu gniazda do handlerów, a `X-Forwarded-For` bez proxy podaje klient.
 *    Wartość podaną przez klienta w tym nagłówku zawsze nadpisujemy. Z nagłówka korzysta limit prób
 *    przy `ZAUFANE_PROXY=0` (`src/lib/bezpieczenstwo/limitProb.ts`).
 *    Działa przy `next start` i `next dev`; na platformach serverless (Vercel) nie ma serwera HTTP
 *    w procesie — tam ustaw `ZAUFANE_PROXY=1`.
 */
import { NAGLOWEK_ADRESU_POLACZENIA } from '@/lib/bezpieczenstwo/limitProb'
import {
  czyFazaBudowania,
  wymagajBezpiecznegoSrodowiska,
} from '@/lib/bezpieczenstwo/srodowisko.mjs'

const ZNACZNIK_LATKI = Symbol.for('sklep.adresPolaczenia')

async function dopisujAdresPolaczenia(): Promise<void> {
  const http = await import('node:http')
  const prototyp = http.Server.prototype as typeof http.Server.prototype & {
    [ZNACZNIK_LATKI]?: boolean
  }
  if (prototyp[ZNACZNIK_LATKI]) return
  const pierwotnyEmit = prototyp.emit
  prototyp.emit = function emitZAdresem(this: unknown, ...argumenty: unknown[]) {
    if (argumenty[0] === 'request') {
      const zadanie = argumenty[1] as import('node:http').IncomingMessage | undefined
      if (zadanie?.headers) {
        const adres = zadanie.socket?.remoteAddress
        if (adres) zadanie.headers[NAGLOWEK_ADRESU_POLACZENIA] = adres
        else delete zadanie.headers[NAGLOWEK_ADRESU_POLACZENIA]
      }
    }
    return Reflect.apply(pierwotnyEmit, this, argumenty) as boolean
  } as typeof prototyp.emit
  prototyp[ZNACZNIK_LATKI] = true
}

/**
 * 3. Porządki w bazie co godzinę także bez ruchu w sklepie (zamówienia online bez potwierdzenia,
 *    nieopłacone przelewy, porzucone koszyki — `src/lib/porzadki.ts`). Payload i konfiguracja
 *    ładowane leniwie przy pierwszym przebiegu, nie przy starcie; zegar nie blokuje zamknięcia procesu.
 */
async function zaplanujPorzadki(): Promise<void> {
  const { zaplanujPorzadkiOkresowe } = await import('@/lib/porzadki')
  zaplanujPorzadkiOkresowe(async () => {
    const [{ getPayload }, { default: config }] = await Promise.all([
      import('payload'),
      import('@payload-config'),
    ])
    return getPayload({ config })
  })
}

/**
 * 4. Strażnik bazy: sklep nie startuje na bazie z zaległymi migracjami (np. po wgraniu nowej wersji
 *    bez `pnpm aktualizuj`) — inaczej przyjmowałby zamówienia na niezgodnym schemacie i wywracał się
 *    dopiero na pierwszym brakującym polu. Działa w `next start` i `next dev` (schematu nie zmienia
 *    już nikt poza migracjami), nie przy `next build`. Bazę czyta tylko do odczytu, bez Payload.
 *    Baza spoza pliku (libsql://): tylko ostrzeżenie — tej nie umiemy odczytać bez Payload.
 */
async function sprawdzMigracjeBazy(): Promise<void> {
  if (czyFazaBudowania() || !['production', 'development'].includes(process.env.NODE_ENV ?? '')) {
    return
  }
  const [{ sciezkaPlikuBazy }, migracje] = await Promise.all([
    import('@/seed/planAktualizacji'),
    import('@/lib/baza/migracje'),
  ])
  const plik = sciezkaPlikuBazy(process.env.DATABASE_URL || 'file:./dane/sklep.db', process.cwd())
  if (!plik) {
    console.warn('Baza nie jest plikiem lokalnym: nie sprawdzam, czy wymaga aktualizacji.')
    return
  }
  const wykonane = migracje.wykonaneMigracjeZPliku(plik)
  const wKodzie = await migracje.migracjeWKodzie()
  const zalegle = migracje.zalegleMigracje(wKodzie, wykonane ?? [])
  const nieznane = (wykonane ?? []).filter((w) => w.batch > 0 && !wKodzie.includes(w.name))
  if (nieznane.length > 0) {
    // Baza nowsza niż kod (np. powrót do starszej wersji bez przywrócenia bazy): ostrzegamy.
    console.warn(
      `Baza ma zmiany, których ta wersja sklepu nie zna (${nieznane.length}). Czy wgrano starszą wersję sklepu na nowszą bazę? docs/WDROZENIE.md, „Gdy aktualizacja się nie powiedzie”.`,
    )
  }
  if (zalegle.length === 0) return
  throw new Error(
    `Sklep nie wystartuje. ${migracje.komunikatZaleglychMigracji(zalegle, wykonane === null)}`,
  )
}

export async function uruchomNode(): Promise<void> {
  try {
    wymagajBezpiecznegoSrodowiska()
    await sprawdzMigracjeBazy()
  } catch (e) {
    console.error(e instanceof Error ? e.message : e)
    process.exit(1)
  }
  await dopisujAdresPolaczenia()
  try {
    await zaplanujPorzadki()
  } catch (e) {
    // Bez zegara porządki i tak ruszają przy ruchu w sklepie; start serwera nie może na tym paść.
    console.error('Nie udało się zaplanować porządków okresowych.', e)
  }
}
