#!/usr/bin/env node
/**
 * `corepack pnpm pierwszy-start` — kreator pierwszego uruchomienia sklepu.
 *
 * Kroki (każdy pomijany, gdy jest już zrobiony; kreator można uruchamiać wiele razy):
 * 1. sprawdza wersję Node.js;
 * 2. instaluje biblioteki, jeśli nie ma katalogu node_modules;
 * 3. tworzy plik .env z .env.example z losowymi sekretami (istniejącego .env NIGDY nie zmienia);
 * 4. tworzy bazę albo ją aktualizuje: kopia i zaległe migracje (`pnpm aktualizuj`);
 * 5. gdy w bazie nie ma administratora: pyta o e-mail i hasło (hasła nie widać przy wpisywaniu)
 *    i zakłada konto przez `pnpm admin:utworz`; hasło trafia tylko do tego procesu, nie do .env;
 * 6. gdy w bazie nie ma produktów: pyta, czy wgrać produkty pokazowe (`pnpm seed`);
 * 7. wypisuje, co dalej.
 *
 * Tryb bez pytań (testy, skrypty): KREATOR_BEZ_PYTAN=1 (włącza się też sam, gdy nie ma terminala),
 * KREATOR_EMAIL, KREATOR_HASLO (potrzebne tylko, gdy trzeba założyć administratora),
 * KREATOR_DANE_POKAZOWE=1 albo 0 (domyślnie 1), KREATOR_ADRES (adres sklepu w nowym .env,
 * domyślnie http://localhost:3210). Sekretów ani hasła kreator nie wypisuje.
 */
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'

import {
  ZMIENNE_Z_SEKRETEM,
  bladDanychAdministratora,
  czyTak,
  krokiDoZrobienia,
  ocenWersjeNode,
  odczytajStan,
  podsumowanie,
  problemyIstniejacegoEnv,
  trescNowegoEnv,
  wczytajEnv,
} from './lib/pierwszy-start.mjs'

const KATALOG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PLIK_ENV = path.join(KATALOG, '.env')
const PLIK_WZORU = path.join(KATALOG, '.env.example')
const MAKS_PROB_HASLA = 3

const BEZ_PYTAN = process.env.KREATOR_BEZ_PYTAN === '1' || !process.stdin.isTTY

/** Zmienne kreatora nie idą dalej do poleceń sklepu (hasło dostaje tylko `admin:utworz`). */
function srodowiskoPolecen(dodatkowe = {}) {
  const env = { ...process.env, ...dodatkowe }
  for (const nazwa of Object.keys(env)) if (nazwa.startsWith('KREATOR_')) delete env[nazwa]
  return env
}

/**
 * Uruchamia `pnpm <argumenty>` tym samym pnpm, które uruchomiło kreator (zmienna npm_execpath),
 * a gdy kreator wystartował z `node`, przez corepack.
 * @returns {Promise<{ kod: number, wyjscie: string }>}
 */
function pnpm(argumenty, { env = {}, przechwyc = false } = {}) {
  const sciezkaPnpm = process.env.npm_execpath
  const przezNode = sciezkaPnpm && /pnpm\.(c?js|mjs)$/.test(sciezkaPnpm)
  const [polecenie, args] = przezNode
    ? [process.execPath, [sciezkaPnpm, ...argumenty]]
    : ['corepack', ['pnpm', ...argumenty]]
  return new Promise((resolve) => {
    const proces = spawn(polecenie, args, {
      cwd: KATALOG,
      env: srodowiskoPolecen(env),
      shell: !przezNode && process.platform === 'win32',
      stdio: przechwyc ? ['ignore', 'pipe', 'inherit'] : ['ignore', 'inherit', 'inherit'],
    })
    let wyjscie = ''
    proces.stdout?.on('data', (dane) => {
      wyjscie += dane.toString()
    })
    proces.on('error', (blad) => {
      console.error(`Nie udało się uruchomić pnpm: ${blad.message}`)
      resolve({ kod: 1, wyjscie })
    })
    proces.on('close', (kod) => resolve({ kod: kod ?? 1, wyjscie }))
  })
}

/** Pytanie w terminalu; przy `ukryj` wpisywanych znaków nie widać. */
function zapytaj(pytanie, ukryj = false) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
    const pisz = rl._writeToOutput.bind(rl)
    let ukrywaj = false
    rl._writeToOutput = (tekst) => {
      if (!ukrywaj) pisz(tekst)
    }
    rl.question(pytanie, (odpowiedz) => {
      rl.close()
      if (ukryj) process.stdout.write('\n')
      resolve(odpowiedz)
    })
    ukrywaj = ukryj
  })
}

const naglowek = (tekst) => console.log(`\n=== ${tekst} ===`)

class BladKreatora extends Error {}

function krokNode() {
  const pakiet = JSON.parse(readFileSync(path.join(KATALOG, 'package.json'), 'utf8'))
  const ocena = ocenWersjeNode(process.version, pakiet.engines?.node ?? '>=22')
  console.log(
    ocena.poziom === 'dobrze' ? `[ OK ] ${ocena.komunikat}` : `[UWAGA] ${ocena.komunikat}`,
  )
  if (ocena.poziom === 'blad') throw new BladKreatora(ocena.komunikat)
}

async function krokBiblioteki() {
  naglowek('Instalacja bibliotek (kilka minut)')
  const { kod } = await pnpm(['install', '--frozen-lockfile'])
  if (kod !== 0) {
    throw new BladKreatora('Instalacja bibliotek nie powiodła się. Przeczytaj komunikat wyżej.')
  }
}

function krokEnv() {
  const sekrety = Object.fromEntries(
    ZMIENNE_Z_SEKRETEM.map((nazwa) => [nazwa, randomBytes(32).toString('hex')]),
  )
  const tresc = trescNowegoEnv(readFileSync(PLIK_WZORU, 'utf8'), {
    sekrety,
    adres: process.env.KREATOR_ADRES?.trim() || undefined,
  })
  // flag 'wx': gdyby .env pojawił się w międzyczasie, zapis się nie uda zamiast go nadpisać.
  writeFileSync(PLIK_ENV, tresc, { flag: 'wx' })
  console.log('[ OK ] Utworzono plik .env z losowym sekretem sklepu (wartości nie wypisuję).')
}

function sprawdzIstniejacyEnv() {
  const problemy = problemyIstniejacegoEnv(wczytajEnv(readFileSync(PLIK_ENV, 'utf8')))
  if (problemy.length === 0) {
    console.log('[ OK ] Plik .env już jest. Kreator go nie zmienia.')
    return
  }
  throw new BladKreatora(
    [
      'Plik .env już jest, ale wymaga poprawki (kreator go nie zmienia):',
      ...problemy.map((p) => `  - ${p}`),
      'Wpisz sekret ręcznie (README, „Plik .env”) albo zmień nazwę pliku .env i uruchom kreator ponownie.',
    ].join('\n'),
  )
}

async function krokBaza() {
  naglowek('Baza danych')
  const { kod } = await pnpm(['aktualizuj'])
  if (kod !== 0)
    throw new BladKreatora('Nie udało się przygotować bazy. Przeczytaj komunikat wyżej.')
}

async function stanBazy() {
  const { kod, wyjscie } = await pnpm(['--silent', 'payload', 'run', 'src/seed/stan.ts'], {
    przechwyc: true,
  })
  const stan = kod === 0 ? odczytajStan(wyjscie) : null
  if (!stan) throw new BladKreatora('Nie udało się odczytać stanu bazy.')
  return stan
}

async function daneAdministratora() {
  if (BEZ_PYTAN) {
    const email = process.env.KREATOR_EMAIL?.trim() ?? ''
    const haslo = process.env.KREATOR_HASLO ?? ''
    if (!email || !haslo) {
      throw new BladKreatora(
        'W bazie nie ma administratora. W trybie bez pytań podaj KREATOR_EMAIL i KREATOR_HASLO.',
      )
    }
    return { email, haslo }
  }
  const email = (await zapytaj('Adres e-mail administratora: ')).trim()
  const haslo = await zapytaj(
    'Hasło administratora (min. 12 znaków; wpisywanych znaków nie widać): ',
    true,
  )
  const powtorzone = await zapytaj('Powtórz hasło: ', true)
  if (haslo !== powtorzone) return { email, haslo, blad: 'Hasła się różnią.' }
  return { email, haslo }
}

async function krokAdministrator() {
  naglowek('Konto administratora')
  for (let proba = 1; proba <= MAKS_PROB_HASLA; proba += 1) {
    const dane = await daneAdministratora()
    const blad = dane.blad ?? bladDanychAdministratora(dane.email, dane.haslo)
    if (!blad) {
      const { kod } = await pnpm(['admin:utworz'], {
        env: {
          ADMIN_EMAIL: dane.email,
          ADMIN_HASLO: dane.haslo,
          SEED_ADMIN_EMAIL: '',
          SEED_ADMIN_PASSWORD: '',
        },
      })
      if (kod === 0) return
      if (BEZ_PYTAN) throw new BladKreatora('Nie udało się założyć konta administratora.')
      console.log('Konto nie powstało (powód wyżej). Spróbuj jeszcze raz.')
      continue
    }
    if (BEZ_PYTAN) throw new BladKreatora(blad)
    console.log(`${blad} Spróbuj jeszcze raz.`)
  }
  throw new BladKreatora('Konto administratora nie powstało. Uruchom kreator ponownie.')
}

async function krokDanePokazowe() {
  naglowek('Produkty pokazowe')
  const wgrac = BEZ_PYTAN
    ? process.env.KREATOR_DANE_POKAZOWE !== '0'
    : czyTak(
        await zapytaj(
          'Wgrać produkty pokazowe (sklep „Warstwa”: 8 produktów, kolory, dostawy)? [T/n] ',
        ),
        true,
      )
  if (!wgrac) {
    console.log(
      'Bez danych pokazowych. Pusta baza nie ma typów wariantów, dostaw ani danych do przelewu:\n' +
        'opis w docs/PIERWSZE-KROKI.md, „Droga B”. Dane pokazowe wgrasz później: corepack pnpm seed',
    )
    return
  }
  const { kod } = await pnpm(['seed'], { env: { SEED_BEZ_ADMINISTRATORA: '1' } })
  if (kod !== 0) throw new BladKreatora('Wgrywanie danych pokazowych nie powiodło się.')
}

async function main() {
  console.log('Kreator pierwszego uruchomienia sklepu\n')
  krokNode()

  const kroki = krokiDoZrobienia({
    saBiblioteki: existsSync(path.join(KATALOG, 'node_modules', '.modules.yaml')),
    jestEnv: existsSync(PLIK_ENV),
  })
  if (kroki.includes('biblioteki')) await krokBiblioteki()
  else console.log('[ OK ] Biblioteki są zainstalowane.')
  if (kroki.includes('env')) krokEnv()
  else sprawdzIstniejacyEnv()

  await krokBaza()

  const pozostale = krokiDoZrobienia({
    saBiblioteki: true,
    jestEnv: true,
    stanBazy: await stanBazy(),
  })
  if (pozostale.includes('administrator')) await krokAdministrator()
  else console.log('[ OK ] Konto administratora już jest.')
  if (pozostale.includes('dane-pokazowe')) await krokDanePokazowe()
  else console.log('[ OK ] W bazie są już produkty.')

  const adres =
    wczytajEnv(readFileSync(PLIK_ENV, 'utf8')).NEXT_PUBLIC_SERVER_URL || 'http://localhost:3210'
  console.log(`\n${podsumowanie({ adres: adres.replace(/\/+$/, '') })}`)
}

try {
  await main()
} catch (blad) {
  console.error(`\n[BŁĄD] ${blad instanceof Error ? blad.message : blad}`)
  if (!(blad instanceof BladKreatora) && blad instanceof Error) console.error(blad.stack)
  process.exitCode = 1
}
