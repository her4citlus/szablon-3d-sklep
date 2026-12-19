// Testy oceny bramki B3 (narzedzia/lib/ocena-b3.mjs) na sztucznych raportach vitest.
// Uruchomienie: node --test narzedzia/testy/ocena-b3.test.mjs
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { WYJATKI_POMINIETYCH, ocenRaportB3 } from '../lib/ocena-b3.mjs'

const KORZEN = 'C:\\sklep'
const PLIK = 'C:\\sklep\\tests\\int\\koszyk.int.spec.ts'

function raport(statusy, { plikNieudany = false } = {}) {
  const assertionResults = statusy.map((status, i) => ({
    fullName: `koszyk test ${i + 1}`,
    status,
  }))
  const ile = (s) => statusy.filter((x) => x === s).length
  return {
    numTotalTests: statusy.length,
    numPassedTests: ile('passed'),
    numFailedTests: ile('failed'),
    numPendingTests: ile('pending') + ile('skipped'),
    numTodoTests: ile('todo'),
    numFailedTestSuites: plikNieudany ? 1 : 0,
    testResults: [{ name: PLIK, status: plikNieudany ? 'failed' : 'passed', assertionResults }],
  }
}

describe('ocena bramki B3', () => {
  it('zielona, gdy wszystkie testy przeszły', () => {
    const w = ocenRaportB3(raport(['passed', 'passed']), {
      kodWyjscia: 0,
      korzen: KORZEN,
      wyjatki: [],
    })
    assert.equal(w.stan, 'zielona')
  })

  it('czerwona bez raportu i bez testów', () => {
    assert.equal(ocenRaportB3(null, { kodWyjscia: 0, wyjatki: [] }).stan, 'czerwona')
    assert.equal(ocenRaportB3(raport([]), { kodWyjscia: 0, wyjatki: [] }).stan, 'czerwona')
  })

  for (const status of ['skipped', 'pending', 'todo']) {
    it(`czerwona przy teście „${status}” bez wpisu na liście wyjątków`, () => {
      const w = ocenRaportB3(raport(['passed', status]), {
        kodWyjscia: 0,
        korzen: KORZEN,
        wyjatki: [],
      })
      assert.equal(w.stan, 'czerwona')
      assert.deepEqual(w.pominiete, ['tests/int/koszyk.int.spec.ts › koszyk test 2'])
      assert.match(w.powod, /pominięty test bez wpisu/)
    })
  }

  it('zielona, gdy pominięty test jest na liście wyjątków (ścieżka względna, ukośniki /)', () => {
    const wyjatki = [
      { plik: 'tests/int/koszyk.int.spec.ts', test: 'koszyk test 2', powod: 'próba' },
    ]
    const w = ocenRaportB3(raport(['passed', 'skipped']), {
      kodWyjscia: 0,
      korzen: KORZEN,
      wyjatki,
    })
    assert.equal(w.stan, 'zielona')
  })

  it('wyjątek dla innego testu nie zwalnia pominiętego', () => {
    const wyjatki = [
      { plik: 'tests/int/koszyk.int.spec.ts', test: 'koszyk test 1', powod: 'próba' },
    ]
    const w = ocenRaportB3(raport(['passed', 'skipped']), {
      kodWyjscia: 0,
      korzen: KORZEN,
      wyjatki,
    })
    assert.equal(w.stan, 'czerwona')
  })

  it('nieaktualny wyjątek nie zmienia koloru, ale jest zgłaszany', () => {
    const wyjatki = [
      { plik: 'tests/int/koszyk.int.spec.ts', test: 'koszyk test 1', powod: 'próba' },
    ]
    const w = ocenRaportB3(raport(['passed']), { kodWyjscia: 0, korzen: KORZEN, wyjatki })
    assert.equal(w.stan, 'zielona')
    assert.deepEqual(w.nieaktualneWyjatki, ['tests/int/koszyk.int.spec.ts › koszyk test 1'])
  })

  it('czerwona przy nieudanym teście, nieudanym pliku i niezerowym kodzie wyjścia', () => {
    assert.equal(ocenRaportB3(raport(['failed']), { kodWyjscia: 1, wyjatki: [] }).stan, 'czerwona')
    assert.equal(
      ocenRaportB3(raport(['passed'], { plikNieudany: true }), { kodWyjscia: 1, wyjatki: [] }).stan,
      'czerwona',
    )
    assert.equal(ocenRaportB3(raport(['passed']), { kodWyjscia: 1, wyjatki: [] }).stan, 'czerwona')
  })

  it('każdy wyjątek na liście ma plik, pełną nazwę testu i uzasadnienie', () => {
    for (const w of WYJATKI_POMINIETYCH) {
      assert.match(w.plik, /^tests\/int\/.+\.int\.spec\.ts$/)
      assert.ok(w.test.trim().length > 0)
      assert.ok(w.powod.trim().length >= 20, `za krótkie uzasadnienie: ${w.test}`)
    }
  })
})
