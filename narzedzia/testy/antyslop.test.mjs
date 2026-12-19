// Testy bramki B7: skrypt musi wykrywać usterki w złym przykładzie i milczeć przy dobrym.
// Uruchomienie: node --test narzedzia/testy/antyslop.test.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { pierwszaRodzina, wlasciwosciPrzejscia } from '../lib/antyslop-reguly.mjs'
import { rozbierzCss, usunKomentarze } from '../lib/tekst-zrodlowy.mjs'

const TUTAJ = path.dirname(fileURLToPath(import.meta.url))
const SKRYPT = path.join(TUTAJ, '..', 'antyslop.mjs')
const KONFIG = path.join(TUTAJ, '..', 'antyslop.config.json')
const PRZYKLADY = path.join(TUTAJ, 'przyklady')

function uruchom(przyklad) {
  const wynik = spawnSync(process.execPath, [SKRYPT, '--json', '--korzen', path.join(PRZYKLADY, przyklad), '--config', KONFIG], {
    encoding: 'utf8',
  })
  assert.notEqual(wynik.status, 2, `antyslop zakończył się błędem narzędzia: ${wynik.stderr}`)
  return { kod: wynik.status, raport: JSON.parse(wynik.stdout) }
}

const ma = (lista, rodzaj, plik, linia) =>
  lista.some((z) => z.rodzaj === rodzaj && z.plik.endsWith(plik) && (linia === undefined || z.linia === linia))

describe('antyslop na złym przykładzie', () => {
  const { kod, raport } = uruchom('zly')
  const { bledy, ostrzezenia } = raport
  const css = 'src/app/(app)/zle.css'
  const tsx = 'src/components/Zly.tsx'

  it('kończy się kodem 1', () => assert.equal(kod, 1))

  const oczekiwaneBledy = [
    ['gradient', css, 1],
    ['text-shadow', css, 2],
    ['rozmycie', css, 3],
    ['rozmycie', css, 4],
    ['akcent', css, 5],
    ['akcent', css, 6],
    ['akcent', css, 11],
    ['akcent', css, 12],
    ['gradient', tsx, 3],
    ['rozmycie', tsx, 4],
    ['text-shadow', tsx, 4],
    ['emoji', tsx, 4],
    ['lorem-ipsum', tsx, 5],
    ['akcent', tsx, 7],
  ]
  for (const [rodzaj, plik, linia] of oczekiwaneBledy) {
    it(`wykrywa ${rodzaj} w ${plik}:${linia}`, () => {
      assert.ok(ma(bledy, rodzaj, plik, linia), `brak błędu ${rodzaj} ${plik}:${linia}\n${JSON.stringify(bledy, null, 1)}`)
    })
  }

  it('wykrywa trzy rodziny czcionek (Comic Neue, Inter, Papyrus)', () => {
    const blad = bledy.find((z) => z.rodzaj === 'czcionki')
    assert.ok(blad, 'brak błędu czcionek')
    for (const r of ['comic neue', 'inter', 'papyrus']) assert.match(blad.opis, new RegExp(r))
  })

  const oczekiwaneOstrzezenia = [
    ['animacja', css, 7],
    ['animacja', css, 10],
    ['heks', css, 2],
    ['heks', tsx, 6],
    ['animacja', tsx, 7],
  ]
  for (const [rodzaj, plik, linia] of oczekiwaneOstrzezenia) {
    it(`ostrzega: ${rodzaj} w ${plik}:${linia}`, () => {
      assert.ok(ma(ostrzezenia, rodzaj, plik, linia), `brak ostrzeżenia ${rodzaj} ${plik}:${linia}`)
    })
  }

  it('podaje plik i linię przy każdym błędzie', () => {
    for (const z of bledy) {
      assert.ok(z.plik, 'zgłoszenie bez pliku')
      assert.ok(Number.isInteger(z.linia) && z.linia > 0, `zgłoszenie bez linii: ${JSON.stringify(z)}`)
    }
  })
})

describe('antyslop na dobrym przykładzie', () => {
  const { kod, raport } = uruchom('dobry')

  it('kończy się kodem 0 i nie zgłasza błędów', () => {
    assert.deepEqual(raport.bledy, [])
    assert.equal(kod, 0)
  })

  it('ostrzega tylko o istnieniu katalogu src/components/ui', () => {
    assert.deepEqual(
      raport.ostrzezenia.map((z) => z.rodzaj),
      ['katalog-ui'],
    )
  })

  it('pomija src/app/(payload) i src/components/ui', () => {
    const pliki = [...raport.bledy, ...raport.ostrzezenia].map((z) => z.plik)
    assert.ok(!pliki.some((p) => p.includes('(payload)')))
  })

  it('liczy dokładnie dwie rodziny czcionek', () => {
    assert.deepEqual(Object.keys(raport.podsumowanie.rodzinyCzcionek).sort(), ['bricolage grotesque', 'onest'])
  })
})

describe('funkcje pomocnicze', () => {
  it('usunKomentarze zachowuje linie i napisy z //', () => {
    const wynik = usunKomentarze("const a = 'http://x' // komentarz\n/* blok\nblok */ b", { jednoliniowe: true })
    assert.equal(wynik.split('\n').length, 3)
    assert.match(wynik, /'http:\/\/x'/)
    assert.doesNotMatch(wynik, /komentarz|blok/)
  })

  it('rozbierzCss zna selektor i linię deklaracji', () => {
    const d = rozbierzCss('.a {\n  color: red;\n}\n@media (min-width: 1px) {\n  .b:hover { opacity: 1 }\n}')
    assert.deepEqual(
      d.map(({ linia, wlasciwosc, selektor }) => [linia, wlasciwosc, selektor]),
      [
        [2, 'color', '.a'],
        [5, 'opacity', '@media (min-width: 1px) › .b:hover'],
      ],
    )
  })

  it('wlasciwosciPrzejscia rozpoznaje właściwości w skrócie transition', () => {
    assert.deepEqual(wlasciwosciPrzejscia('opacity 200ms ease, transform 1s cubic-bezier(0, 0, 1, 1)'), ['opacity', 'transform'])
    assert.deepEqual(wlasciwosciPrzejscia('200ms'), ['all'])
    assert.deepEqual(wlasciwosciPrzejscia('background-color .2s'), ['background-color'])
  })

  it('pierwszaRodzina pomija zmienne i rodziny ogólne', () => {
    assert.equal(pierwszaRodzina("'Onest', sans-serif"), 'onest')
    assert.equal(pierwszaRodzina('var(--font-tekst), sans-serif'), null)
    assert.equal(pierwszaRodzina('system-ui'), null)
  })
})
