// Ocena bramki B3 (vitest, tests/int) z raportu JSON — osobno od uruchamiania, żeby dało się ją
// sprawdzić testem bez odpalania całego zestawu (narzedzia/testy/ocena-b3.test.mjs).
//
// Bramka jest czerwona, gdy: nie ma raportu albo testów; vitest skończył się kodem innym niż 0;
// jakiś test albo plik testów nie przeszedł; JAKIKOLWIEK test został pominięty (skip, todo,
// warunek w trakcie), a nie ma go na jawnej liście wyjątków niżej.
//
// Lista wyjątków może tylko maleć albo rosnąć z uzasadnieniem w `powod`. Pozycja, której test już
// nie jest pomijany, nie zmienia koloru bramki, ale trafia do opisu jako „nieaktualny wyjątek” —
// wtedy usuń ją z listy.
//
// Lista jest pusta, bo 14.12.2026 żaden test nie był pomijany (999 z 999 wykonanych). Wcześniejsze
// „24 pominięte” pochodziły z przebiegu po nieudanym `baza:aktualizuj`: plik
// tests/int/bezpieczenstwo/naprawy.int.spec.ts nie wczytał się, a vitest policzył jego testy jako
// pominięte. Taki przebieg ta ocena i tak uznaje za czerwony (nieudany plik testów).

/**
 * Testy celowo warunkowe. `plik` — ścieżka względem katalogu projektu z ukośnikami `/`,
 * `test` — pełna nazwa testu z raportu vitest (`fullName`: opisy bloków i nazwa testu po spacji).
 * @type {ReadonlyArray<{ plik: string, test: string, powod: string }>}
 */
export const WYJATKI_POMINIETYCH = Object.freeze([])

const STANY_POMINIECIA = new Set(['skipped', 'pending', 'todo', 'disabled'])

const naUkosniki = (sciezka) => sciezka.replace(/\\/g, '/')

/** Ścieżka pliku testów względem katalogu projektu (raport vitest ma ścieżki bezwzględne). */
function sciezkaWzgledna(nazwa, korzen) {
  const plik = naUkosniki(nazwa)
  const baza = korzen ? `${naUkosniki(korzen).replace(/\/$/, '')}/` : ''
  if (baza && plik.toLowerCase().startsWith(baza.toLowerCase())) return plik.slice(baza.length)
  return plik
}

const kluczTestu = (plik, test) => `${plik}\u0000${test}`

/**
 * @param {object | null} raport  JSON z `vitest --reporter=json`
 * @param {{ kodWyjscia: number, korzen?: string, wyjatki?: ReadonlyArray<{ plik: string, test: string }> }} opcje
 * @returns {{ stan: 'zielona' | 'czerwona', powod: string, pominiete: string[], nieaktualneWyjatki: string[] }}
 */
export function ocenRaportB3(raport, { kodWyjscia, korzen, wyjatki = WYJATKI_POMINIETYCH }) {
  const czerwona = (powod) => ({ stan: 'czerwona', powod, pominiete: [], nieaktualneWyjatki: [] })
  if (!raport || typeof raport !== 'object') return czerwona('brak raportu vitest')
  if (!raport.numTotalTests) return czerwona('brak testów w tests/int')

  const pliki = Array.isArray(raport.testResults) ? raport.testResults : []
  const testy = pliki.flatMap((p) =>
    (p.assertionResults ?? []).map((t) => ({
      plik: sciezkaWzgledna(p.name ?? '', korzen),
      test: t.fullName ?? t.title ?? '',
      status: t.status,
    })),
  )
  const dozwolone = new Set(wyjatki.map((w) => kluczTestu(w.plik, w.test)))
  const pominiete = testy.filter((t) => STANY_POMINIECIA.has(t.status))
  const pominieteBezWyjatku = pominiete.filter((t) => !dozwolone.has(kluczTestu(t.plik, t.test)))
  const wciazPomijane = new Set(pominiete.map((t) => kluczTestu(t.plik, t.test)))
  const nieaktualneWyjatki = wyjatki
    .filter((w) => !wciazPomijane.has(kluczTestu(w.plik, w.test)))
    .map((w) => `${w.plik} › ${w.test}`)

  const nieudanePliki = pliki.filter(
    (p) => p.status === 'failed' && !(p.assertionResults ?? []).some((t) => t.status === 'failed'),
  )
  const nieudany = testy.find((t) => t.status === 'failed')
  const opis =
    `${raport.numPassedTests ?? 0}/${raport.numTotalTests} testów, nieudane ${raport.numFailedTests ?? 0}, ` +
    `pominięte ${pominiete.length} (bez wyjątku ${pominieteBezWyjatku.length})` +
    (nieaktualneWyjatki.length ? `, nieaktualne wyjątki ${nieaktualneWyjatki.length}` : '')
  const wynik = (stan, powod) => ({
    stan,
    powod,
    pominiete: pominieteBezWyjatku.map((t) => `${t.plik} › ${t.test}`),
    nieaktualneWyjatki,
  })

  if (nieudany || (raport.numFailedTests ?? 0) > 0)
    return wynik(
      'czerwona',
      `${opis}; np. ${nieudany ? `${nieudany.plik} › ${nieudany.test}` : 'nieudany test'}`,
    )
  if (nieudanePliki.length || (raport.numFailedTestSuites ?? 0) > 0) {
    const plik = nieudanePliki[0]
      ? sciezkaWzgledna(nieudanePliki[0].name ?? '', korzen)
      : 'plik testów'
    return wynik('czerwona', `${opis}; plik testów nie wczytał się: ${plik}`)
  }
  if (pominieteBezWyjatku.length) {
    const t = pominieteBezWyjatku[0]
    return wynik(
      'czerwona',
      `${opis}; pominięty test bez wpisu w WYJATKI_POMINIETYCH (narzedzia/lib/ocena-b3.mjs): ${t.plik} › ${t.test}`,
    )
  }
  if (kodWyjscia !== 0)
    return wynik('czerwona', `${opis}; vitest zakończył się kodem ${kodWyjscia}`)
  return wynik('zielona', opis)
}
