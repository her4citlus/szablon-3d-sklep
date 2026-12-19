/**
 * Kwoty w panelu: sprzedawca wpisuje i widzi złote („49,50”), w bazie zostają grosze (4950) —
 * witryna, płatności i zamówienia liczą w groszach. Czyste funkcje bez importów serwerowych:
 * używa ich pole kwoty w przeglądarce (`./PoleKwoty`) i walidacja pól w konfiguracji Payload.
 *
 * Zasada: zapis niejednoznaczny („1.234,50”, „12,345”) albo błędny jest odrzucany z komunikatem.
 * Nic nie jest „poprawiane” po cichu — pomyłka o dwa rzędy wielkości w cenie kosztuje sprzedawcę.
 */

/** Największa kwota w panelu: 999 999,99 zł. Wyżej to na pewno pomyłka, nie cena wydruku. */
export const MAKS_GROSZY = 99_999_999

export type WynikKwoty = { ok: true; grosze: number | null } | { ok: false; blad: string }

const KOMUNIKAT_CYFRY = 'Wpisz kwotę cyframi, np. 49,50.'
const KOMUNIKAT_ZA_DUZA = 'Za duża kwota — najwyżej 999 999,99 zł.'
const KOMUNIKAT_UJEMNA = 'Kwota nie może być ujemna.'

// Spacje, które przeglądarka albo arkusz wstawia między tysiącami: zwykła, niełamiąca, wąskie.
const SPACJE = /[   ]/g
const CZESC_CALKOWITA = /^(\d+|\d{1,3}( \d{3})+)$/

const odrzuc = (blad: string): WynikKwoty => ({ ok: false, blad })

function zbytDuzoCyfrPoPrzecinku(calkowita: string, ulamek: string): string {
  const jakoTysiace = `${calkowita} ${ulamek}`
  return ulamek.length === 3
    ? `Po przecinku wpisz najwyżej dwie cyfry (grosze). Jeśli chodziło o tysiące, oddziel je spacją: ${jakoTysiace}.`
    : 'Po przecinku wpisz najwyżej dwie cyfry (grosze).'
}

/** Zamienia tekst wpisany przez sprzedawcę na grosze; puste pole to `null` (brak kwoty). */
export function czytajKwote(tekst: string): WynikKwoty {
  const bezZl = tekst
    .replace(SPACJE, ' ')
    .trim()
    .replace(/\s*zł$/i, '')
    .trim()
  if (bezZl === '') {
    // Samo „zł” to nie brak kwoty, tylko kwota bez cyfr.
    return /zł/i.test(tekst) ? odrzuc(KOMUNIKAT_CYFRY) : { ok: true, grosze: null }
  }
  if (/^[-−–]/.test(bezZl)) return odrzuc(KOMUNIKAT_UJEMNA)
  if (!/^[\d ,.]+$/.test(bezZl) || !/\d/.test(bezZl)) return odrzuc(KOMUNIKAT_CYFRY)

  const separatory = bezZl.match(/[,.]/g) ?? []
  if (separatory.length > 1) {
    return odrzuc(
      'Niejednoznaczny zapis: wpisz tylko jeden znak dziesiętny (przecinek albo kropkę), a tysiące oddziel spacją, np. 1 234,50.',
    )
  }

  const [calkowitaZSpacjami, ulamek = ''] = bezZl.split(/[,.]/)
  const calkowita = calkowitaZSpacjami.trim() === '' ? '0' : calkowitaZSpacjami.trim()
  if (!/^\d*$/.test(ulamek)) return odrzuc(KOMUNIKAT_CYFRY)
  if (ulamek.length > 2) return odrzuc(zbytDuzoCyfrPoPrzecinku(calkowita, ulamek))
  if (!CZESC_CALKOWITA.test(calkowita)) {
    return odrzuc('Spację wstawiaj tylko między tysiącami, np. 1 249,00.')
  }

  const cyfry = calkowita.replace(/ /g, '').replace(/^0+(?=\d)/, '')
  // Długość sprawdzana przed `Number`, żeby bardzo długi ciąg cyfr nie stracił dokładności.
  if (cyfry.length > 6) return odrzuc(KOMUNIKAT_ZA_DUZA)
  const grosze = Number(cyfry) * 100 + Number(ulamek.padEnd(2, '0'))
  return grosze > MAKS_GROSZY ? odrzuc(KOMUNIKAT_ZA_DUZA) : { ok: true, grosze }
}

const formatPola = new Intl.NumberFormat('pl-PL', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: 'always',
})

/** Grosze jako tekst pola: „49,50”, „1 249,00” (zwykłe spacje, bez „zł”); brak kwoty → pusty tekst. */
export function kwotaDoPola(grosze: number | null | undefined): string {
  if (typeof grosze !== 'number' || !Number.isFinite(grosze)) return ''
  return formatPola.format(Math.round(grosze) / 100).replace(/\s/g, ' ')
}

/**
 * Wartość pola kwoty w formularzu panelu, gdy sprzedawca wpisał tekst, którego nie da się odczytać.
 * Widok dokumentu Payload nie uruchamia walidacji klienta przed zapisem (sprawdza dopiero serwer),
 * więc pole nie może zostawić w formularzu poprzedniej ani pośredniej kwoty („1.23” w drodze do
 * „1.234,50”) — zostawia ten znacznik. Serwer go odrzuca: walidacja formularza (`walidujGrosze`)
 * i kontrola surowych danych zapisu (`tekstZamiastKwoty`), zanim Payload zamieni tekst na liczbę.
 */
export const ZNACZNIK_BLEDNEJ_KWOTY = 'niepoprawna-kwota'

export const KOMUNIKAT_BLEDNEJ_KWOTY =
  'Kwota w tym polu jest niepoprawna — popraw ją, zanim zapiszesz zmiany.'

/**
 * Kontrola surowych danych zapisu (przed zamianą typów przez Payload): Payload zamienia tekst
 * w polu liczbowym przez `parseFloat`, więc „1 234,50” przysłane jako tekst dałoby po cichu 1 grosz,
 * a „12,345” — 12 groszy. Kwota w groszach musi przyjść jako liczba; tekst zawsze odrzucamy.
 * Zwraca komunikat błędu albo `null`, gdy wartość nie jest tekstem.
 */
export function tekstZamiastKwoty(wartosc: unknown): string | null {
  if (typeof wartosc !== 'string') return null
  if (wartosc === ZNACZNIK_BLEDNEJ_KWOTY) return KOMUNIKAT_BLEDNEJ_KWOTY
  return wartosc.trim() === '' ? null : 'Kwota musi być liczbą groszy, nie tekstem.'
}

/**
 * `validate` pól z kwotą w groszach: także zapis przez API nie przejdzie z ceną ujemną, ułamkiem
 * grosza ani tekstem. Puste pole jest poprawne, chyba że pole jest wymagane (`required`).
 */
export function walidujGrosze(wartosc: unknown, opcje?: { required?: boolean }): true | string {
  if (wartosc === ZNACZNIK_BLEDNEJ_KWOTY) return KOMUNIKAT_BLEDNEJ_KWOTY
  if (wartosc === null || wartosc === undefined || wartosc === '') {
    return opcje?.required ? 'Podaj kwotę.' : true
  }
  if (typeof wartosc !== 'number' || !Number.isFinite(wartosc)) {
    return 'Kwota musi być liczbą groszy.'
  }
  if (wartosc < 0) return KOMUNIKAT_UJEMNA
  if (!Number.isInteger(wartosc)) return 'Kwota w bazie to całe grosze — bez ułamka grosza.'
  if (wartosc > MAKS_GROSZY) return KOMUNIKAT_ZA_DUZA
  return true
}
