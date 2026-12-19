// Pomocnicze funkcje bramki B7: usuwanie komentarzy z zachowaniem numerów linii
// i prosty rozbiór CSS na deklaracje z łańcuchem selektorów.

/**
 * Zastępuje komentarze spacjami (nowe linie zostają), więc numery linii się nie zmieniają.
 * Szanuje napisy w cudzysłowach i szablonach, żeby „http://” w napisie nie uciął linii.
 * @param {string} zrodlo
 * @param {{ jednoliniowe: boolean }} opcje jednoliniowe = komentarze `//` (JS/TS, nie CSS)
 * @returns {string}
 */
export function usunKomentarze(zrodlo, { jednoliniowe }) {
  let wynik = ''
  let i = 0
  let cudzyslow = null
  while (i < zrodlo.length) {
    const z = zrodlo[i]
    const nast = zrodlo[i + 1]
    if (cudzyslow) {
      wynik += z
      if (z === '\\') {
        wynik += nast ?? ''
        i += 2
        continue
      }
      if (z === cudzyslow || (z === '\n' && cudzyslow !== '`')) cudzyslow = null
      i += 1
      continue
    }
    if (z === '"' || z === "'" || z === '`') {
      cudzyslow = z
      wynik += z
      i += 1
      continue
    }
    if (z === '/' && nast === '*') {
      const koniec = zrodlo.indexOf('*/', i + 2)
      const kawalek = zrodlo.slice(i, koniec === -1 ? zrodlo.length : koniec + 2)
      wynik += kawalek.replace(/[^\n]/g, ' ')
      i += kawalek.length
      continue
    }
    if (jednoliniowe && z === '/' && nast === '/') {
      const koniec = zrodlo.indexOf('\n', i)
      const dlugosc = (koniec === -1 ? zrodlo.length : koniec) - i
      wynik += ' '.repeat(dlugosc)
      i += dlugosc
      continue
    }
    wynik += z
    i += 1
  }
  return wynik
}

/**
 * Rozbiera CSS na deklaracje. Każda deklaracja zna łańcuch bloków nad sobą
 * (selektory i reguły @), więc można sprawdzić, w jakim selektorze użyto akcentu.
 * To nie jest pełny parser CSS; wystarcza do plików pisanych ręcznie.
 * @param {string} zrodlo CSS bez komentarzy
 * @returns {{ linia: number, wlasciwosc: string, wartosc: string, selektor: string, wKeyframes: boolean, apply: boolean }[]}
 */
export function rozbierzCss(zrodlo) {
  const deklaracje = []
  const stos = []
  let bufor = ''
  let liniaBufora = 1
  let linia = 1
  let nawiasy = 0
  let cudzyslow = null

  const zamknijBufor = () => {
    const tresc = bufor.trim()
    bufor = ''
    if (!tresc || stos.length === 0) return
    const selektor = stos.join(' › ')
    const wKeyframes = stos.some((s) => /^@(-[a-z]+-)?keyframes\b/i.test(s))
    if (/^@apply\s/i.test(tresc)) {
      deklaracje.push({ linia: liniaBufora, wlasciwosc: '@apply', wartosc: tresc.slice(6).trim(), selektor, wKeyframes, apply: true })
      return
    }
    if (tresc.startsWith('@')) return
    const dwukropek = tresc.indexOf(':')
    if (dwukropek === -1) return
    deklaracje.push({
      linia: liniaBufora,
      wlasciwosc: tresc.slice(0, dwukropek).trim().toLowerCase(),
      wartosc: tresc.slice(dwukropek + 1).trim(),
      selektor,
      wKeyframes,
      apply: false,
    })
  }

  for (const z of zrodlo) {
    if (cudzyslow) {
      if (z === cudzyslow) cudzyslow = null
      bufor += z
    } else if (z === '"' || z === "'") {
      cudzyslow = z
      bufor += z
    } else if (z === '(') {
      nawiasy += 1
      bufor += z
    } else if (z === ')') {
      nawiasy = Math.max(0, nawiasy - 1)
      bufor += z
    } else if (z === '{' && nawiasy === 0) {
      stos.push(bufor.trim().replace(/\s+/g, ' '))
      bufor = ''
    } else if (z === '}' && nawiasy === 0) {
      zamknijBufor()
      stos.pop()
    } else if (z === ';' && nawiasy === 0) {
      zamknijBufor()
    } else {
      if (bufor.trim() === '' && z.trim() !== '') liniaBufora = linia
      bufor += z
    }
    if (z === '\n') linia += 1
  }
  return deklaracje
}

/** Numer linii (od 1) dla pozycji w tekście. */
export function liniaPozycji(tekst, pozycja) {
  let linia = 1
  for (let i = 0; i < pozycja && i < tekst.length; i += 1) if (tekst[i] === '\n') linia += 1
  return linia
}
