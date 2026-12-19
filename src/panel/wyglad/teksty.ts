/**
 * Poprawki tekstów, które Payload składa w kodzie komponentów, a nie w tłumaczeniach:
 * - podpowiedź wyszukiwarki listy dokleja nazwy pól wielką literą („Szukaj: Nazwa lub Krótki opis”),
 * - przycisk zakładki listy to „Wszystkie” + nazwa kolekcji („Wszystkie Produkty”),
 * - opis pliku to surowy rozmiar i typ MIME („53KB — model/gltf-binary”).
 * Funkcje są czyste i idempotentne (poprawiony tekst zostaje bez zmian); w panelu stosuje je
 * `PoprawkiTekstow` (`src/panel/wyglad/PoprawkiTekstow.tsx`).
 */

/** Skrótowiec (SEO, ID, URL) albo nazwa zaczynająca się od dwóch wielkich liter zostaje bez zmian. */
const SKROTOWIEC = /^\p{Lu}[\p{Lu}\d]/u

/** Nazwa pola lub kolekcji w środku zdania: pierwsza litera mała („Krótki opis” → „krótki opis”). */
export function malaLitera(etykieta: string): string {
  if (etykieta === '' || SKROTOWIEC.test(etykieta)) return etykieta
  return etykieta.charAt(0).toLocaleLowerCase('pl') + etykieta.slice(1)
}

export interface SlowaWyszukiwarki {
  /** Początek podpowiedzi, np. „Szukaj: ” (wzór `general:searchBy` bez nazwy pola). */
  szukaj: string
  /** Spójnik przed ostatnią nazwą, np. „lub” (`general:or`). */
  lub: string
}

const escape = (tekst: string): string => tekst.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** „Szukaj: Email klienta lub Numer” → „Szukaj: email klienta lub numer”. */
export function podpowiedzWyszukiwania(tekst: string, slowa: SlowaWyszukiwarki): string {
  if (!slowa.szukaj || !tekst.startsWith(slowa.szukaj)) return tekst
  const separator = new RegExp(`(, | ${escape(slowa.lub)} )`)
  const nazwy = tekst
    .slice(slowa.szukaj.length)
    .split(separator)
    .map((czesc, i) => (i % 2 === 0 ? malaLitera(czesc) : czesc))
  return slowa.szukaj + nazwy.join('')
}

/** Typy plików po ludzku; nieznany typ zostaje w postaci MIME. */
const TYPY_PLIKOW: Record<string, string> = {
  'model/gltf-binary': 'model 3D (GLB)',
  'image/webp': 'obraz WebP',
  'image/jpeg': 'obraz JPEG',
  'image/png': 'obraz PNG',
  'image/avif': 'obraz AVIF',
  'image/gif': 'obraz GIF',
  'image/svg+xml': 'grafika SVG',
  'application/pdf': 'dokument PDF',
}

const ROZMIAR = /^(\d+(?:\.\d+)?)\s?(bytes|KB|MB|GB|TB)$/
const WYMIARY = /^(\d+)x(\d+)$/
const SAM_ODDZIELNIK = /^[\s ]*[-—][\s ]*$/
const ODDZIELNIK = /[\s ]+[-—][\s ]+/

function czescOpisuPliku(czesc: string): string {
  const rozmiar = ROZMIAR.exec(czesc)
  if (rozmiar) {
    const jednostka = rozmiar[2] === 'bytes' ? 'B' : rozmiar[2]
    return `${rozmiar[1]!.replace('.', ',')} ${jednostka}`
  }
  const wymiary = WYMIARY.exec(czesc)
  if (wymiary) return `${wymiary[1]}×${wymiary[2]}`
  if (czesc === 'x') return '×'
  return TYPY_PLIKOW[czesc] ?? czesc
}

/**
 * Jeden kawałek tekstu z opisu pliku: cały opis („53KB — model/gltf-binary” → „53 KB, model 3D
 * (GLB)”) albo jego część, gdy Payload składa opis z kilku węzłów („568KB”, „ - ”, „image/webp”).
 */
export function opisPliku(tekst: string): string {
  if (SAM_ODDZIELNIK.test(tekst)) return ', '
  return tekst.split(ODDZIELNIK).map(czescOpisuPliku).join(', ')
}

/** Węzły tekstowe elementu w kolejności dokumentu. */
function wezlyTekstu(element: Element): Text[] {
  const wezly: Text[] = []
  const chodzik = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  for (let wezel = chodzik.nextNode(); wezel; wezel = chodzik.nextNode()) wezly.push(wezel as Text)
  return wezly
}

/** Zmienia tekst węzła tylko wtedy, gdy jest inny — inaczej obserwator zmian kręciłby się w kółko. */
function ustawTekst(wezel: Text, nowy: string): void {
  if (wezel.data !== nowy) wezel.data = nowy
}

function ustawAtrybut(element: Element, nazwa: string, nowy: string): void {
  if (element.getAttribute(nazwa) !== nowy) element.setAttribute(nazwa, nowy)
}

/**
 * Poprawia teksty w drzewie panelu. Zmienia tylko wartości istniejących węzłów tekstu i atrybuty
 * (nie dodaje ani nie usuwa węzłów), więc React dalej aktualizuje te same węzły co wcześniej.
 */
export function poprawTekstyPanelu(korzen: ParentNode, slowa: SlowaWyszukiwarki): void {
  for (const pole of korzen.querySelectorAll('.search-filter__input')) {
    for (const atrybut of ['placeholder', 'aria-label']) {
      const tekst = pole.getAttribute(atrybut)
      if (tekst) ustawAtrybut(pole, atrybut, podpowiedzWyszukiwania(tekst, slowa))
    }
  }
  // „Wszystkie Produkty”: pierwszy węzeł to „Wszystkie”, dalsze to nazwa kolekcji w środku zdania.
  for (const przycisk of korzen.querySelectorAll('.default-list-view-tabs > :first-child')) {
    const wezly = wezlyTekstu(przycisk).filter((w) => w.data.trim() !== '')
    for (const wezel of wezly.slice(1)) ustawTekst(wezel, malaLitera(wezel.data))
  }
  for (const opis of korzen.querySelectorAll(
    '.file-meta__size-type, .upload-relationship-details__meta',
  )) {
    for (const wezel of wezlyTekstu(opis)) ustawTekst(wezel, opisPliku(wezel.data))
  }
}
