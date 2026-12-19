#!/usr/bin/env node
// Bramka B7 (anty-slop): liczy w kodzie witryny rzeczy zakazane w docs/KIERUNEK.md.
// Użycie: node narzedzia/antyslop.mjs [--json] [--korzen <katalog>] [--config <plik>]
// Kod wyjścia: 0 = brak błędów (ostrzeżenia dozwolone), 1 = są błędy, 2 = narzędzie nie mogło działać.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { rozbierzCss, usunKomentarze } from './lib/tekst-zrodlowy.mjs'
import { sprawdzPlik, zbierzAliasyAkcentu } from './lib/antyslop-reguly.mjs'

const KATALOG_NARZEDZI = path.dirname(fileURLToPath(import.meta.url))
const ROZSZERZENIA_KODU = new Set(['.tsx', '.ts', '.jsx', '.js', '.mjs'])
const ROZSZERZENIA_STYLU = new Set(['.css', '.scss'])

function parsujArgumenty(argv) {
  const opcje = { json: false, korzen: path.resolve(KATALOG_NARZEDZI, '..'), config: null }
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i]
    if (a === '--json') opcje.json = true
    else if (a === '--korzen') opcje.korzen = path.resolve(argv[(i += 1)])
    else if (a === '--config') opcje.config = path.resolve(argv[(i += 1)])
    else throw new Error(`Nieznana opcja: ${a}`)
  }
  opcje.config ??= path.join(opcje.korzen, 'narzedzia', 'antyslop.config.json')
  return opcje
}

function wczytajKonfiguracje(sciezka) {
  if (!existsSync(sciezka)) throw new Error(`Brak pliku konfiguracji: ${sciezka}`)
  const konfig = JSON.parse(readFileSync(sciezka, 'utf8'))
  const wymagane = ['katalogiWitryny', 'katalogiStylow', 'pomijane', 'plikiTokenow', 'akcent', 'dozwoloneWlasciwosciAnimacji']
  const brak = wymagane.filter((k) => !(k in konfig))
  if (brak.length) throw new Error(`W ${sciezka} brakuje kluczy: ${brak.join(', ')}`)
  return { maksRodzinCzcionek: 2, ostrzezenieGdyIstnieje: [], ...konfig }
}

const wzgledna = (korzen, sciezka) => path.relative(korzen, sciezka).split(path.sep).join('/')
const jestPominiety = (rel, pomijane) => pomijane.some((p) => rel === p || rel.startsWith(`${p}/`))

function zbierzPliki(korzen, katalogi, rozszerzenia, pomijane) {
  const wynik = []
  const odwiedz = (abs) => {
    const rel = wzgledna(korzen, abs)
    if (jestPominiety(rel, pomijane)) return
    const info = statSync(abs)
    if (info.isDirectory()) {
      for (const wpis of readdirSync(abs)) odwiedz(path.join(abs, wpis))
    } else if (rozszerzenia.has(path.extname(abs).toLowerCase()) && !abs.endsWith('.d.ts')) {
      wynik.push(rel)
    }
  }
  for (const k of katalogi) {
    const abs = path.join(korzen, k)
    if (existsSync(abs)) odwiedz(abs)
  }
  return wynik
}

export function uruchomAntyslop({ korzen, config }) {
  const konfig = wczytajKonfiguracje(config)
  const pomijane = [...konfig.pomijane, 'node_modules', '.next']
  const wszystkieRozszerzenia = new Set([...ROZSZERZENIA_KODU, ...ROZSZERZENIA_STYLU])
  const pliki = [
    ...new Set([
      ...zbierzPliki(korzen, konfig.katalogiWitryny, wszystkieRozszerzenia, pomijane),
      ...zbierzPliki(korzen, konfig.katalogiStylow, ROZSZERZENIA_STYLU, pomijane),
    ]),
  ].sort()

  const zgloszenia = []
  const widziane = new Set()
  const zglos = (poziom, rodzaj, plik, linia, opis, fragment) => {
    const klucz = `${poziom}|${rodzaj}|${plik}|${linia}|${opis}`
    if (widziane.has(klucz)) return
    widziane.add(klucz)
    zgloszenia.push({ poziom, rodzaj, plik, linia, opis, fragment })
  }

  for (const k of konfig.ostrzezenieGdyIstnieje) {
    if (existsSync(path.join(korzen, k))) {
      zglos('ostrzezenie', 'katalog-ui', k, 0, `katalog ${k} nadal istnieje (komponenty shadcn); B7 go nie sprawdza`, '')
    }
  }

  const wczytane = pliki.map((plik) => {
    const tekst = readFileSync(path.join(korzen, plik), 'utf8')
    const jestCss = ROZSZERZENIA_STYLU.has(path.extname(plik).toLowerCase())
    const bezKomentarzy = usunKomentarze(tekst, { jednoliniowe: !jestCss })
    return { plik, tekst, bezKomentarzy, jestCss }
  })
  const plikiCss = wczytane.filter((p) => p.jestCss).map((p) => ({ deklaracje: rozbierzCss(p.bezKomentarzy) }))
  const kontekst = {
    zglos,
    konfig,
    aliasyAkcentu: zbierzAliasyAkcentu(plikiCss, konfig.akcent.zmienna),
    czcionki: new Map(),
  }
  for (const p of wczytane) sprawdzPlik(p, kontekst)

  const rodziny = [...kontekst.czcionki.keys()]
  if (rodziny.length > konfig.maksRodzinCzcionek) {
    const pierwsze = kontekst.czcionki.get(rodziny[konfig.maksRodzinCzcionek])[0]
    const [plik, linia] = pierwsze.split(/:(?=\d+$)/)
    const lista = rodziny.map((r) => `${r} (${kontekst.czcionki.get(r).join(', ')})`).join('; ')
    zglos('blad', 'czcionki', plik, Number(linia), `${rodziny.length} rodzin czcionek, dozwolone ${konfig.maksRodzinCzcionek}: ${lista}`, '')
  }

  const bledy = zgloszenia.filter((z) => z.poziom === 'blad')
  const ostrzezenia = zgloszenia.filter((z) => z.poziom === 'ostrzezenie')
  const policz = (lista) => lista.reduce((acc, z) => ({ ...acc, [z.rodzaj]: (acc[z.rodzaj] ?? 0) + 1 }), {})
  return {
    bledy,
    ostrzezenia,
    podsumowanie: {
      sprawdzonePliki: pliki.length,
      bledy: bledy.length,
      ostrzezenia: ostrzezenia.length,
      bledyWgRodzaju: policz(bledy),
      ostrzezeniaWgRodzaju: policz(ostrzezenia),
      rodzinyCzcionek: Object.fromEntries(kontekst.czcionki),
    },
  }
}

function wypiszTekstowo(wynik) {
  const linia = (z) => `${z.plik}${z.linia ? `:${z.linia}` : ''}  [${z.rodzaj}] ${z.opis}${z.fragment ? `\n      ${z.fragment}` : ''}`
  for (const z of wynik.bledy) console.log(`BŁĄD        ${linia(z)}`)
  for (const z of wynik.ostrzezenia) console.log(`ostrzeżenie ${linia(z)}`)
  const p = wynik.podsumowanie
  console.log(`\nB7 anty-slop: ${p.sprawdzonePliki} plików, ${p.bledy} błędów, ${p.ostrzezenia} ostrzeżeń`)
  if (p.bledy) console.log(`  błędy: ${JSON.stringify(p.bledyWgRodzaju)}`)
  if (p.ostrzezenia) console.log(`  ostrzeżenia: ${JSON.stringify(p.ostrzezeniaWgRodzaju)}`)
  console.log(`  rodziny czcionek: ${Object.keys(p.rodzinyCzcionek).join(', ') || 'brak'}`)
}

const czyGlowny = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (czyGlowny) {
  let opcje
  try {
    opcje = parsujArgumenty(process.argv.slice(2))
    const wynik = uruchomAntyslop(opcje)
    if (opcje.json) console.log(JSON.stringify(wynik, null, 2))
    else wypiszTekstowo(wynik)
    process.exitCode = wynik.bledy.length > 0 ? 1 : 0
  } catch (blad) {
    console.error(`antyslop: ${blad.message}`)
    process.exitCode = 2
  }
}
