#!/usr/bin/env node
// Bramki jakości z docs/BRAMKI.md jedną komendą: `corepack pnpm bramki`.
// Kolejność: B1 (typy, lint, build) → B3 (vitest tests/int) → B3-gitleaks → B7 (anty-slop) →
// build produkcyjny na porcie 3210: B4, B5, B6 → serwer dev na porcie 3210: B2 (dostawca `testowy`
// działa tylko poza produkcją, docs/PLATNOSCI.md). Każda bramka liczy się osobno; czerwona nie przerywa reszty.
// Opcje: --tylko B1,B7   --plan (wypisz, co by się uruchomiło)   --b2-na-produkcji
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { uruchomAntyslop } from './antyslop.mjs'
import { ocenRaportB3 } from './lib/ocena-b3.mjs'
import { ostatniaLinia, portZajety, uruchomPolecenie, uruchomSerwer } from './lib/procesy.mjs'

const KORZEN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ROBOCZE = path.join(KORZEN, 'narzedzia', '_robocze')
const LOGI = path.join(ROBOCZE, 'bramki-logi')
const PORT = 3210
const BAZA_URL = `http://localhost:${PORT}`

const BRAMKI = [
  { id: 'B1', nazwa: 'typy, lint, build' },
  { id: 'B3', nazwa: 'bezpieczeństwo: testy tests/int' },
  { id: 'B3-gitleaks', nazwa: 'bezpieczeństwo: gitleaks' },
  { id: 'B7', nazwa: 'anty-slop' },
  { id: 'B4', nazwa: 'dostępność (axe)', serwer: 'produkcja', projekty: ['B4'] },
  { id: 'B5', nazwa: 'szybkość (LCP, CLS)', serwer: 'produkcja', projekty: ['B5'] },
  { id: 'B6', nazwa: 'układ i konsola', serwer: 'produkcja', projekty: ['B6'] },
  { id: 'B2', nazwa: 'ścieżka zakupu', serwer: 'dev', projekty: ['B2-telefon', 'B2-ekran'] },
]

const POLECENIA = {
  typecheck: 'corepack pnpm typecheck',
  lint: 'corepack pnpm lint',
  build: 'corepack pnpm build',
  ocenaB3Testy: 'node --test narzedzia/testy/ocena-b3.test.mjs',
  vitest:
    'corepack pnpm test:int --reporter=default --reporter=json --outputFile=narzedzia/_robocze/vitest.json',
  gitleaks:
    'gitleaks git --no-banner --redact --exit-code 1 --report-format json --report-path narzedzia/_robocze/gitleaks.json .',
  antyslopTesty: 'node --test narzedzia/testy/antyslop.test.mjs',
  antyslop:
    'node narzedzia/antyslop.mjs (wywołane w procesie, raport w narzedzia/_robocze/antyslop.json)',
  serwerProdukcja: 'corepack pnpm start',
  serwerDev: 'corepack pnpm dev',
  playwright: (projekty) =>
    `corepack pnpm exec playwright test ${projekty.map((p) => `--project=${p}`).join(' ')} --reporter=list,json`,
}

function parsujArgumenty(argv) {
  const opcje = { tylko: null, plan: false, b2NaProdukcji: false }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--plan') opcje.plan = true
    else if (a === '--b2-na-produkcji') opcje.b2NaProdukcji = true
    else if (a === '--tylko')
      opcje.tylko = (argv[(i += 1)] ?? '')
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
    else if (a.startsWith('--tylko='))
      opcje.tylko = a
        .slice(8)
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
    else
      throw new Error(`Nieznana opcja: ${a} (dostępne: --tylko B1,B7  --plan  --b2-na-produkcji)`)
  }
  if (opcje.tylko) {
    const nieznane = opcje.tylko.filter(
      (t) => !BRAMKI.some((b) => b.id.toUpperCase().startsWith(t)),
    )
    if (nieznane.length)
      throw new Error(
        `Nieznane bramki: ${nieznane.join(', ')} (są: ${BRAMKI.map((b) => b.id).join(', ')})`,
      )
  }
  return opcje
}

const wybrana = (opcje, bramka) =>
  !opcje.tylko || opcje.tylko.some((t) => bramka.id.toUpperCase().startsWith(t))
const plikLogu = (id) => path.join(LOGI, `${id}.log`)
const wynik = (stan, powod) => ({ stan, powod })

function gitleaksDostepny() {
  const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['gitleaks'], {
    encoding: 'utf8',
  })
  return r.status === 0
}

// ---------- bramki bez serwera ----------

async function bramkaB1(stanRunu) {
  const kroki = []
  for (const [nazwa, polecenie] of [
    ['typecheck', POLECENIA.typecheck],
    ['lint', POLECENIA.lint],
    ['build', POLECENIA.build],
  ]) {
    const { kod, ogon } = await uruchomPolecenie(polecenie, {
      cwd: KORZEN,
      plikLogu: plikLogu('B1'),
    })
    if (nazwa === 'build') stanRunu.buildOk = kod === 0
    const ile = nazwa === 'typecheck' ? (ogon.match(/error TS\d+/g) ?? []).length : null
    kroki.push(
      kod === 0
        ? `${nazwa} OK`
        : `${nazwa}: ${ile ? `${ile} błędów TS, ` : ''}${ostatniaLinia(ogon, 120)}`,
    )
  }
  const zle = kroki.filter((k) => !k.endsWith(' OK'))
  return wynik(zle.length ? 'czerwona' : 'zielona', zle.length ? zle.join(' | ') : kroki.join(', '))
}

async function bramkaB3() {
  // Najpierw testy samej oceny bramki (jak w B7): zepsuta ocena nie może dać fałszywej zieleni.
  const testyOceny = await uruchomPolecenie(POLECENIA.ocenaB3Testy, {
    cwd: KORZEN,
    plikLogu: plikLogu('B3'),
  })
  if (testyOceny.kod !== 0)
    return wynik('czerwona', `testy oceny B3 nie przechodzą: ${ostatniaLinia(testyOceny.ogon)}`)
  const raport = path.join(ROBOCZE, 'vitest.json')
  rmSync(raport, { force: true })
  const { kod, ogon } = await uruchomPolecenie(POLECENIA.vitest, {
    cwd: KORZEN,
    plikLogu: plikLogu('B3'),
  })
  if (!existsSync(raport)) return wynik('czerwona', `brak raportu vitest: ${ostatniaLinia(ogon)}`)
  // Pominięty test bez wpisu na liście wyjątków też czerwieni bramkę (narzedzia/lib/ocena-b3.mjs).
  const ocena = ocenRaportB3(JSON.parse(readFileSync(raport, 'utf8')), {
    kodWyjscia: kod,
    korzen: KORZEN,
  })
  for (const t of ocena.pominiete) console.log(`\n  B3: pominięty bez wyjątku: ${t}`)
  for (const w of ocena.nieaktualneWyjatki)
    console.log(`\n  B3: nieaktualny wyjątek (usuń z listy): ${w}`)
  return wynik(ocena.stan, ocena.powod)
}

async function bramkaGitleaks() {
  if (!gitleaksDostepny()) return wynik('brak', 'brak narzędzia gitleaks w PATH')
  const { kod, ogon } = await uruchomPolecenie(POLECENIA.gitleaks, {
    cwd: KORZEN,
    plikLogu: plikLogu('B3-gitleaks'),
  })
  if (kod === 0) return wynik('zielona', 'historia gita bez znalezisk')
  const raport = path.join(ROBOCZE, 'gitleaks.json')
  if (existsSync(raport)) {
    const znaleziska = JSON.parse(readFileSync(raport, 'utf8'))
    const miejsca = znaleziska
      .slice(0, 3)
      .map((z) => `${z.File}:${z.StartLine} (${z.RuleID})`)
      .join(', ')
    return wynik('czerwona', `${znaleziska.length} znalezisk: ${miejsca}`)
  }
  return wynik('czerwona', ostatniaLinia(ogon))
}

async function bramkaB7() {
  const testy = await uruchomPolecenie(POLECENIA.antyslopTesty, {
    cwd: KORZEN,
    plikLogu: plikLogu('B7'),
  })
  if (testy.kod !== 0)
    return wynik('czerwona', `testy skryptu antyslop nie przechodzą: ${ostatniaLinia(testy.ogon)}`)
  const raport = uruchomAntyslop({
    korzen: KORZEN,
    config: path.join(KORZEN, 'narzedzia', 'antyslop.config.json'),
  })
  writeFileSync(path.join(ROBOCZE, 'antyslop.json'), JSON.stringify(raport, null, 2))
  const p = raport.podsumowanie
  const pierwszy = raport.bledy[0]
  const opis =
    `${p.bledy} błędów ${JSON.stringify(p.bledyWgRodzaju)}, ${p.ostrzezenia} ostrzeżeń` +
    (pierwszy ? `; np. ${pierwszy.plik}:${pierwszy.linia} ${pierwszy.rodzaj}` : '')
  return wynik(p.bledy === 0 ? 'zielona' : 'czerwona', opis)
}

// ---------- bramki przeglądarkowe ----------

function zbierzTesty(suite) {
  return [
    ...(suite.specs ?? []).flatMap((s) => s.tests.map((t) => ({ tytul: s.title, test: t }))),
    ...(suite.suites ?? []).flatMap(zbierzTesty),
  ]
}

async function bramkaPlaywright(bramka, tryb) {
  const raport = path.join(ROBOCZE, `playwright-${bramka.id}.json`)
  rmSync(raport, { force: true })
  const env = {
    E2E_BAZA_URL: BAZA_URL,
    E2E_TRYB: tryb,
    PLAYWRIGHT_JSON_OUTPUT_FILE: raport,
    PLAYWRIGHT_JSON_OUTPUT_NAME: raport,
  }
  const { kod, ogon } = await uruchomPolecenie(POLECENIA.playwright(bramka.projekty), {
    cwd: KORZEN,
    env,
    plikLogu: plikLogu(bramka.id),
  })
  if (!existsSync(raport))
    return wynik('czerwona', `brak raportu Playwright: ${ostatniaLinia(ogon)}`)
  const r = JSON.parse(readFileSync(raport, 'utf8'))
  const { expected = 0, unexpected = 0, flaky = 0, skipped = 0 } = r.stats ?? {}
  const razem = expected + unexpected + flaky + skipped
  if (razem === 0)
    return wynik(
      'czerwona',
      `brak testów dla ${bramka.id}${r.errors?.length ? `: ${ostatniaLinia(r.errors[0].message ?? '')}` : ''}`,
    )
  const opis = `${expected}/${razem} zaliczonych, nieudane ${unexpected}, pominięte ${skipped}`
  if (kod === 0 && unexpected === 0 && flaky === 0 && skipped === 0) return wynik('zielona', opis)
  const nieudany = r.suites
    .flatMap(zbierzTesty)
    .find(({ test }) => test.status === 'unexpected' || test.status === 'flaky')
  const blad =
    nieudany?.test.results.flatMap((x) => x.errors ?? [])[0]?.message ??
    r.errors?.[0]?.message ??
    ogon
  const pierwszaLinia =
    blad
      .replace(/\u001b\[[0-9;]*m/g, '')
      .split('\n')
      .find((l) => l.trim()) ?? ''
  return wynik(
    'czerwona',
    `${opis}; ${nieudany ? `„${nieudany.tytul}”: ` : ''}${pierwszaLinia.trim().slice(0, 200)}`,
  )
}

async function fazaSerwera({ tryb, bramki, wyniki, stanRunu }) {
  const ustaw = (powod) =>
    bramki.forEach((b) => (wyniki[b.id] = { ...wynik('czerwona', powod), czasS: 0 }))
  if (
    tryb === 'produkcja' &&
    !stanRunu.buildOk &&
    !existsSync(path.join(KORZEN, '.next', 'BUILD_ID'))
  ) {
    return ustaw('brak buildu produkcyjnego (B1 build nie przeszedł albo nie był uruchomiony)')
  }
  if (tryb === 'produkcja' && stanRunu.buildOk === false)
    return ustaw('build w B1 nie przeszedł, nie mierzę starego buildu')
  if (await portZajety(PORT))
    return ustaw(`port ${PORT} zajęty przez inny proces; nie zatrzymuję cudzych serwerów`)

  const polecenie = tryb === 'produkcja' ? POLECENIA.serwerProdukcja : POLECENIA.serwerDev
  const logSerwera = path.join(LOGI, `serwer-${tryb}.log`)
  let serwer
  try {
    serwer = await uruchomSerwer(polecenie, {
      cwd: KORZEN,
      // `next start` pod adresem localhost odmawia startu bez tej flagi (audyt A-09), a dostawca
      // `testowy` w B2 rejestruje się tylko z PLATNOSCI_TESTOWE=1 (docs/PLATNOSCI.md). Ta sama flaga
      // zostawiona w lokalnym `.env` zatrzymałaby start produkcyjny, więc tam jest jawnie wyłączona
      // (zmienna procesu wygrywa z plikiem `.env`).
      env:
        tryb === 'produkcja'
          ? { PROBA_PRODUKCJI_LOKALNIE: '1', PLATNOSCI_TESTOWE: '0' }
          : { PLATNOSCI_TESTOWE: '1' },
      plikLogu: logSerwera,
      url: BAZA_URL,
      limitStartuMs: tryb === 'dev' ? 240_000 : 120_000,
    })
  } catch (blad) {
    return ustaw(`serwer ${tryb} nie wystartował: ${blad.message}`)
  }
  console.log(
    `  serwer ${tryb} działa (PID ${serwer.pid}), log: ${path.relative(KORZEN, logSerwera)}`,
  )
  try {
    for (const b of bramki) {
      const start = Date.now()
      process.stdout.write(`  ${b.id} … `)
      wyniki[b.id] = {
        ...(await bramkaPlaywright(b, tryb)),
        czasS: Math.round((Date.now() - start) / 1000),
      }
      console.log(wyniki[b.id].stan)
    }
  } finally {
    serwer.zatrzymaj()
    console.log(`  serwer ${tryb} zatrzymany (PID ${serwer.pid})`)
  }
}

// ---------- przebieg ----------

function wypiszPlan(wybrane, opcje) {
  console.log(`Plan bramek (katalog ${KORZEN}):`)
  const opisPolecen = {
    B1: [POLECENIA.typecheck, POLECENIA.lint, POLECENIA.build],
    B3: [POLECENIA.ocenaB3Testy, POLECENIA.vitest],
    'B3-gitleaks': [
      gitleaksDostepny()
        ? POLECENIA.gitleaks
        : '(gitleaks nie ma w PATH → bramka „brak”, czerwona)',
    ],
    B7: [POLECENIA.antyslopTesty, POLECENIA.antyslop],
  }
  for (const b of wybrane) {
    const tryb = b.id === 'B2' && opcje.b2NaProdukcji ? 'produkcja' : b.serwer
    const polecenia = opisPolecen[b.id] ?? [
      `${tryb === 'produkcja' ? POLECENIA.serwerProdukcja : POLECENIA.serwerDev} (port ${PORT}, zatrzymanie po PID)`,
      `${POLECENIA.playwright(b.projekty)}  [E2E_BAZA_URL=${BAZA_URL} E2E_TRYB=${tryb}]`,
    ]
    console.log(`\n${b.id} — ${b.nazwa}`)
    for (const p of polecenia) console.log(`    ${p}`)
  }
  console.log(
    `\nWynik: tabela w konsoli i ${path.relative(KORZEN, path.join(ROBOCZE, 'bramki.json'))}`,
  )
}

function wypiszTabele(wiersze) {
  const szer = [12, 34, 10, 6]
  const wiersz = (k) =>
    `${k[0].padEnd(szer[0])} ${k[1].padEnd(szer[1])} ${k[2].padEnd(szer[2])} ${k[3].padStart(szer[3])}  ${k[4]}`
  console.log(`\n${wiersz(['bramka', 'co sprawdza', 'stan', 'czas', 'powód'])}`)
  console.log('-'.repeat(110))
  for (const w of wiersze) console.log(wiersz([w.bramka, w.nazwa, w.stan, `${w.czasS}s`, w.powod]))
}

async function main() {
  const opcje = parsujArgumenty(process.argv.slice(2))
  const wybrane = BRAMKI.filter((b) => wybrana(opcje, b))
  if (opcje.plan) return wypiszPlan(wybrane, opcje)

  mkdirSync(LOGI, { recursive: true })
  for (const b of wybrane) rmSync(plikLogu(b.id), { force: true })
  const poczatek = new Date()
  const wyniki = {}
  const stanRunu = { buildOk: undefined }
  const funkcje = {
    B1: () => bramkaB1(stanRunu),
    B3: bramkaB3,
    'B3-gitleaks': bramkaGitleaks,
    B7: bramkaB7,
  }

  for (const b of wybrane.filter((x) => !x.serwer)) {
    const start = Date.now()
    process.stdout.write(`${b.id} (${b.nazwa}) … `)
    try {
      wyniki[b.id] = await funkcje[b.id]()
    } catch (blad) {
      wyniki[b.id] = wynik('czerwona', `błąd narzędzia: ${blad.message}`)
    }
    wyniki[b.id].czasS = Math.round((Date.now() - start) / 1000)
    console.log(wyniki[b.id].stan)
  }

  const trybB2 = opcje.b2NaProdukcji ? 'produkcja' : 'dev'
  const przegladarkowe = wybrane
    .filter((b) => b.serwer)
    .map((b) => ({ ...b, serwer: b.id === 'B2' ? trybB2 : b.serwer }))
  for (const tryb of ['produkcja', 'dev']) {
    const bramki = przegladarkowe.filter((b) => b.serwer === tryb)
    if (!bramki.length) continue
    console.log(`Faza serwera: ${tryb} (${bramki.map((b) => b.id).join(', ')})`)
    try {
      await fazaSerwera({ tryb, bramki, wyniki, stanRunu })
    } catch (blad) {
      bramki.forEach(
        (b) =>
          (wyniki[b.id] ??= { ...wynik('czerwona', `błąd narzędzia: ${blad.message}`), czasS: 0 }),
      )
    }
  }

  const wiersze = wybrane.map((b) => ({ bramka: b.id, nazwa: b.nazwa, ...wyniki[b.id] }))
  wypiszTabele(wiersze)
  const plikWyniku = path.join(ROBOCZE, 'bramki.json')
  writeFileSync(
    plikWyniku,
    JSON.stringify(
      { poczatek: poczatek.toISOString(), koniec: new Date().toISOString(), bramki: wiersze },
      null,
      2,
    ),
  )
  console.log(
    `\nZapisano ${path.relative(KORZEN, plikWyniku)}; logi w ${path.relative(KORZEN, LOGI)}`,
  )
  process.exitCode = wiersze.every((w) => w.stan === 'zielona') ? 0 : 1
}

main().catch((blad) => {
  console.error(`bramki: ${blad.message}`)
  process.exitCode = 2
})
