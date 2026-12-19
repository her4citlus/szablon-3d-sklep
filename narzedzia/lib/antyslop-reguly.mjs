// Reguły bramki B7 (anty-slop). Każda reguła dostaje plik i zgłasza usterki przez `zglos`.
// Źródło zasad: docs/KIERUNEK.md, sekcje „Tokeny”, „Gdzie wolno użyć akcentu”, „Zakazy”.
import { rozbierzCss } from './tekst-zrodlowy.mjs'

// Granice „tokenu” klasy Tailwinda w kodzie (napis, className, cn(...)).
const L = String.raw`(?<=^|[\s"'\x60{(,])`
const P = String.raw`(?=$|[\s"'\x60)},])`
const WARIANT = String.raw`(?:[\w\[\]&=-]+:)*!?`
const PALETA =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|' +
  'purple|fuchsia|pink|rose|black|white|transparent|current|inherit|primary|secondary|accent|muted|background|' +
  'foreground|card|popover|destructive|akcent|tusz|tlo|kafel|powierzchnia'

const klasa = (wzor) => new RegExp(`${L}${WARIANT}(?:${wzor})${P}`)

const WZORY_KODU = [
  { rodzaj: 'gradient', re: /\b(?:repeating-)?(?:linear|radial|conic)-gradient\s*\(/i, opis: 'gradient CSS' },
  { rodzaj: 'gradient', re: /<(?:linear|radial)Gradient\b/, opis: 'gradient SVG' },
  { rodzaj: 'gradient', re: klasa(String.raw`bg-gradient-to-[a-z]{1,2}`), opis: 'klasa gradientu Tailwinda' },
  {
    rodzaj: 'gradient',
    re: klasa(String.raw`bg-(?:linear|radial|conic)(?:-to-[a-z]{1,2}|-\d+|-\[[^\]\s]+\])?`),
    opis: 'klasa gradientu Tailwinda',
  },
  {
    rodzaj: 'gradient',
    re: klasa(String.raw`(?:from|via|to)-(?:(?:${PALETA})(?:-\d{2,3})?(?:\/\d{1,3})?|\[[^\]\s]+\])`),
    opis: 'przystanek gradientu Tailwinda (from-/via-/to-)',
  },
  { rodzaj: 'text-shadow', re: /\btext-shadow\s*:|\btextShadow\s*:/, opis: 'cień tekstu' },
  { rodzaj: 'text-shadow', re: klasa(String.raw`text-shadow(?:-[\w\[\]\/.#-]+)?`), opis: 'klasa cienia tekstu' },
  { rodzaj: 'rozmycie', re: /\bbackdrop-filter\s*:|\bbackdropFilter\s*:|WebkitBackdropFilter/, opis: 'backdrop-filter' },
  { rodzaj: 'rozmycie', re: /(?<![\w-])filter\s*:\s*['"\x60]?[^;'"\x60]*\bblur\(/i, opis: 'filter: blur' },
  {
    rodzaj: 'rozmycie',
    re: klasa(
      String.raw`(?:backdrop-)?blur(?:-[\w\[\]]+)?|backdrop-(?:brightness|contrast|grayscale|hue-rotate|invert|opacity|saturate|sepia|filter)(?:-[\w\[\]]+)?`,
    ),
    opis: 'klasa rozmycia Tailwinda',
  },
]

const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}️/u
const LOREM = /lorem\s+ipsum/i
const HEKS = /(?<![\w&])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g
const PRZEJSCIE_TW = klasa(String.raw`transition(?:-all|-colors|-shadow)?`)
const GENERYCZNE = new Set(
  'serif sans-serif monospace cursive fantasy system-ui ui-sans-serif ui-serif ui-monospace ui-rounded emoji math fangsong inherit initial unset revert revert-layer -apple-system blinkmacsystemfont'.split(
    ' ',
  ),
)
const CZASY_I_KRZYWE =
  /^(?:-?[\d.]+m?s|ease|ease-in|ease-out|ease-in-out|linear|step-start|step-end|allow-discrete|normal|(?:cubic-bezier|steps|linear)\(.*\))$/i

const fragment = (linia) => linia.trim().slice(0, 140)

/** Dzieli po przecinkach poza nawiasami. */
function podzielPoPrzecinkach(wartosc) {
  const czesci = []
  let glebokosc = 0
  let biezacy = ''
  for (const z of wartosc) {
    if (z === '(') glebokosc += 1
    if (z === ')') glebokosc -= 1
    if (z === ',' && glebokosc === 0) {
      czesci.push(biezacy)
      biezacy = ''
    } else biezacy += z
  }
  czesci.push(biezacy)
  return czesci.map((c) => c.trim()).filter(Boolean)
}

/** Właściwości animowane przez wartość `transition` (skrót). */
export function wlasciwosciPrzejscia(wartosc) {
  return podzielPoPrzecinkach(wartosc.replace(/!important/i, '')).map((czesc) => {
    const tokeny = czesc.match(/[^\s(]+(?:\([^)]*\))?/g) ?? []
    return (tokeny.find((t) => !CZASY_I_KRZYWE.test(t)) ?? 'all').toLowerCase()
  })
}

/** Pierwsza rodzina czcionki z listy font-family albo null, gdy to zmienna lub rodzina ogólna. */
export function pierwszaRodzina(wartosc) {
  const pierwsza = podzielPoPrzecinkach(wartosc)[0]
  if (!pierwsza) return null
  const nazwa = pierwsza.replace(/!important/i, '').trim().replace(/^['"]|['"]$/g, '').trim()
  if (!nazwa || /^var\(/i.test(nazwa) || GENERYCZNE.has(nazwa.toLowerCase())) return null
  return normalizujRodzine(nazwa)
}

export const normalizujRodzine = (nazwa) => nazwa.replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()

/** Zbiera nazwy zmiennych CSS, które są aliasami akcentu (także pośrednio). */
export function zbierzAliasyAkcentu(plikiCss, zmienna) {
  const aliasy = new Set([zmienna])
  const definicje = plikiCss.flatMap(({ deklaracje }) => deklaracje.filter((d) => d.wlasciwosc.startsWith('--')))
  let zmiana = true
  while (zmiana) {
    zmiana = false
    for (const d of definicje) {
      if (!aliasy.has(d.wlasciwosc) && uzywaZmiennej(d.wartosc, aliasy)) {
        aliasy.add(d.wlasciwosc)
        zmiana = true
      }
    }
  }
  return aliasy
}

function uzywaZmiennej(tekst, nazwy) {
  for (const m of tekst.matchAll(/var\(\s*(--[\w-]+)\s*[,)]/g)) if (nazwy.has(m[1])) return true
  return false
}

/**
 * Sprawdza jeden plik. `kontekst` zawiera konfigurację, aliasy akcentu, mapę czcionek i funkcję zglos.
 */
export function sprawdzPlik({ plik, tekst, bezKomentarzy, jestCss }, kontekst) {
  const { zglos, konfig } = kontekst
  const jestTokenem = konfig.plikiTokenow.includes(plik)
  const akcentWolnyWPliku = jestTokenem || konfig.akcent.dozwolonePliki.includes(plik)
  const liniePelne = tekst.split('\n')
  const linie = bezKomentarzy.split('\n')

  // Emoji sprawdzamy w całym pliku (także w komentarzach), lorem ipsum tylko w kodzie.
  liniePelne.forEach((linia, i) => {
    if (EMOJI.test(linia)) zglos('blad', 'emoji', plik, i + 1, 'znak emoji (KIERUNEK: „Żadnych emoji w interfejsie”)', fragment(linia))
  })

  linie.forEach((linia, i) => {
    if (LOREM.test(linia)) zglos('blad', 'lorem-ipsum', plik, i + 1, 'lorem ipsum zamiast prawdziwego tekstu', fragment(linia))
    for (const w of WZORY_KODU) if (w.re.test(linia)) zglos('blad', w.rodzaj, plik, i + 1, w.opis, fragment(linia))
    sprawdzHeksy(linia, i + 1, { plik, jestTokenem, akcentWolnyWPliku }, kontekst)
    if (!jestCss) sprawdzLinieKodu(linia, i + 1, { plik, akcentWolnyWPliku }, kontekst)
  })

  if (jestCss) sprawdzCss(bezKomentarzy, { plik, akcentWolnyWPliku }, kontekst)
  else sprawdzCzcionkiKodu(bezKomentarzy, plik, kontekst)
}

function sprawdzHeksy(linia, nr, { plik, jestTokenem, akcentWolnyWPliku }, { zglos, konfig }) {
  if (jestTokenem) return
  const akcenty = new Set(konfig.akcent.heksy.map((h) => h.toLowerCase()))
  for (const m of linia.matchAll(HEKS)) {
    if (akcenty.has(m[0].toLowerCase()) && !akcentWolnyWPliku) {
      zglos('blad', 'akcent', plik, nr, `surowy heks akcentu ${m[0]} poza plikiem tokenów`, fragment(linia))
    } else {
      zglos('ostrzezenie', 'heks', plik, nr, `surowy kolor ${m[0]} poza plikiem tokenów (użyj zmiennej)`, fragment(linia))
    }
  }
}

function sprawdzLinieKodu(linia, nr, { plik, akcentWolnyWPliku }, kontekst) {
  const { zglos, aliasyAkcentu } = kontekst
  if (!akcentWolnyWPliku) {
    const tw = klasa(String.raw`(?:bg|text|border|ring|outline|fill|stroke|decoration|caret|divide|shadow)-akcent(?:\/\d+)?`)
    if (uzywaZmiennej(linia, aliasyAkcentu) || tw.test(linia)) {
      zglos('blad', 'akcent', plik, nr, 'akcent w komponencie spoza listy dozwolonych plików (antyslop.config.json)', fragment(linia))
    }
  }
  const styl = linia.match(/\btransition\s*:\s*['"\x60]([^'"\x60]+)['"\x60]/)
  if (styl) ostrzezOAnimacji(wlasciwosciPrzejscia(styl[1]), plik, nr, linia, kontekst)
  if (PRZEJSCIE_TW.test(linia)) {
    zglos('ostrzezenie', 'animacja', plik, nr, 'klasa transition/transition-all/-colors/-shadow animuje więcej niż opacity i transform', fragment(linia))
  }
}

function ostrzezOAnimacji(wlasciwosci, plik, nr, linia, { zglos, konfig }) {
  const zle = wlasciwosci.filter((w) => w !== 'none' && !konfig.dozwoloneWlasciwosciAnimacji.includes(w))
  if (zle.length) {
    zglos('ostrzezenie', 'animacja', plik, nr, `animacja właściwości ${zle.join(', ')} (dozwolone: opacity, transform)`, fragment(linia))
  }
}

function sprawdzCss(bezKomentarzy, { plik, akcentWolnyWPliku }, kontekst) {
  const { zglos, konfig, aliasyAkcentu, czcionki } = kontekst
  const selektoryAkcentu = konfig.akcent.dozwoloneSelektory.map((s) => new RegExp(s))
  for (const d of rozbierzCss(bezKomentarzy)) {
    const opisLinii = `${d.selektor} { ${d.wlasciwosc}: ${d.wartosc} }`
    if (d.apply) continue // klasy z @apply sprawdzają wzorce kodu linia po linii
    if (uzywaZmiennej(d.wartosc, aliasyAkcentu) && !akcentWolnyWPliku && !selektoryAkcentu.some((re) => re.test(d.selektor))) {
      zglos('blad', 'akcent', plik, d.linia, `akcent w selektorze „${d.selektor}” spoza listy dozwolonych`, fragment(opisLinii))
    }
    if (d.wlasciwosc === 'transition') ostrzezOAnimacji(wlasciwosciPrzejscia(d.wartosc), plik, d.linia, opisLinii, kontekst)
    if (d.wlasciwosc === 'transition-property') {
      ostrzezOAnimacji(podzielPoPrzecinkach(d.wartosc).map((w) => w.toLowerCase()), plik, d.linia, opisLinii, kontekst)
    }
    if (d.wKeyframes && !konfig.dozwoloneWlasciwosciAnimacji.includes(d.wlasciwosc) && !d.wlasciwosc.startsWith('--')) {
      ostrzezOAnimacji([d.wlasciwosc], plik, d.linia, opisLinii, kontekst)
    }
    const czyCzcionka = d.wlasciwosc === 'font-family' || /^--font(-|$)/.test(d.wlasciwosc)
    const rodzina = czyCzcionka ? pierwszaRodzina(d.wartosc) : null
    if (rodzina) dodajCzcionke(czcionki, rodzina, plik, d.linia)
  }
}

function sprawdzCzcionkiKodu(tekst, plik, { czcionki }) {
  const linia = (indeks) => tekst.slice(0, indeks).split('\n').length
  for (const m of tekst.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]next\/font\/google['"]/g)) {
    for (const nazwa of m[1].split(',').map((n) => n.trim().split(/\s+as\s+/)[0]).filter(Boolean)) {
      if (nazwa !== 'type') dodajCzcionke(czcionki, normalizujRodzine(nazwa), plik, linia(m.index))
    }
  }
  // Pakiet `geist`: geist/font/sans = rodzina „Geist”, geist/font/mono = „Geist Mono”.
  for (const m of tekst.matchAll(/from\s*['"]geist\/font\/(\w+)['"]/g)) {
    const rodzina = m[1] === 'sans' ? 'geist' : `geist ${m[1]}`
    dodajCzcionke(czcionki, rodzina, plik, linia(m.index))
  }
  for (const m of tekst.matchAll(/\blocalFont\s*\(/g)) {
    const zrodlo = tekst.slice(m.index, m.index + 400).match(/(?:src|path)\s*:\s*['"\x60]([^'"\x60]+)['"\x60]/)
    const plikCzcionki = zrodlo ? zrodlo[1].split('/').pop().replace(/\.[a-z0-9]+$/i, '') : `lokalna@${plik}`
    const rodzina = plikCzcionki.replace(/[-_ ]?(thin|light|regular|medium|semibold|bold|extrabold|black|variable|vf|italic|\[[^\]]*\]|\d{3})+$/gi, '')
    dodajCzcionke(czcionki, normalizujRodzine(rodzina.replace(/-/g, ' ')), plik, linia(m.index))
  }
  for (const m of tekst.matchAll(/fontFamily\s*:\s*['"\x60]([^'"\x60]+)['"\x60]/g)) {
    const rodzina = pierwszaRodzina(m[1])
    if (rodzina) dodajCzcionke(czcionki, rodzina, plik, linia(m.index))
  }
  for (const m of tekst.matchAll(/font-\[['"]?([^\]'",]+)/g)) {
    const rodzina = pierwszaRodzina(m[1].replace(/_/g, ' '))
    if (rodzina) dodajCzcionke(czcionki, rodzina, plik, linia(m.index))
  }
}

function dodajCzcionke(czcionki, rodzina, plik, linia) {
  const miejsca = czcionki.get(rodzina) ?? []
  czcionki.set(rodzina, [...miejsca, `${plik}:${linia}`])
}
