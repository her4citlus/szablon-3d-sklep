/**
 * Przewidywany dzień wysyłki nowego zamówienia, liczony z kolejki druku (Ustawienia sklepu →
 * Treści sklepu → „Ile rzeczy drukujesz dziennie”). Czyste funkcje bez importów serwerowych —
 * witryna liczy datę na serwerze, a formularz zamówienia dostaje gotowy „dziś” w `PlanWysylki`,
 * więc przeglądarka nie czyta zegara (bez niezgodności hydratacji).
 *
 * Zasady: dni robocze to poniedziałek–piątek bez świąt ustawowych w Polsce; dzień złożenia
 * zamówienia się nie liczy; dni druku = (sztuki w kolejce + sztuki zamówienia) / dziennie,
 * zaokrąglone w górę, ale nie mniej niż „od” z Czasu realizacji. Daty to napisy „RRRR-MM-DD”
 * w strefie Europe/Warsaw; arytmetyka na nich idzie w UTC, więc zmiana czasu jej nie dotyczy.
 */

/** Wszystko, czego potrzeba do policzenia terminu dla dowolnej liczby sztuk. */
export interface PlanWysylki {
  /** Dzisiejszy dzień w Polsce, „RRRR-MM-DD”. */
  dzis: string
  /** Sztuki z zamówień opłaconych, jeszcze niewydrukowanych. */
  sztukWKolejce: number
  /** Ile rzeczy sprzedawca drukuje dziennie (co najmniej 1). */
  dziennie: number
  /** Dolna granica „Czasu realizacji” w dniach roboczych. */
  odDni: number
}

const DZIEN_MS = 24 * 60 * 60 * 1000
/** Od tego roku Wigilia jest dniem wolnym od pracy (ustawa z 2024 r.). */
const WIGILIA_WOLNA_OD = 2025
/** Bezpiecznik pętli: termin dalej niż za dwa lata robocze to błąd danych, nie kolejka. */
const MAKS_DNI_ROBOCZYCH = 520

const STALE_SWIETA = [
  '01-01',
  '01-06',
  '05-01',
  '05-03',
  '08-15',
  '11-01',
  '11-11',
  '12-25',
  '12-26',
]

const DZIEN_TYGODNIA_DOPELNIACZ = [
  'niedzieli',
  'poniedziałku',
  'wtorku',
  'środy',
  'czwartku',
  'piątku',
  'soboty',
]

const DZIS_W_WARSZAWIE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Warsaw',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const DZIEN_I_MIESIAC = new Intl.DateTimeFormat('pl-PL', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
})

const naDate = (dzien: string): Date => new Date(`${dzien}T00:00:00Z`)
const naNapis = (data: Date): string => data.toISOString().slice(0, 10)
const plus = (dzien: string, dni: number): string =>
  naNapis(new Date(naDate(dzien).getTime() + dni * DZIEN_MS))

/** Niedziela Wielkanocna (algorytm Meeusa/Jonesa/Butchera, kalendarz gregoriański). */
function wielkanoc(rok: number): string {
  const a = rok % 19
  const b = Math.floor(rok / 100)
  const c = rok % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const miesiac = Math.floor((h + l - 7 * m + 114) / 31)
  const dzien = ((h + l - 7 * m + 114) % 31) + 1
  return `${rok}-${String(miesiac).padStart(2, '0')}-${String(dzien).padStart(2, '0')}`
}

const pamiecSwiat = new Map<number, ReadonlySet<string>>()

/** Dni ustawowo wolne od pracy w Polsce w danym roku, jako „RRRR-MM-DD”. */
export function swietaWPolsce(rok: number): ReadonlySet<string> {
  const zapamietane = pamiecSwiat.get(rok)
  if (zapamietane) return zapamietane
  const niedzielaWielkanocna = wielkanoc(rok)
  const swieta = new Set([
    ...STALE_SWIETA.map((md) => `${rok}-${md}`),
    ...(rok >= WIGILIA_WOLNA_OD ? [`${rok}-12-24`] : []),
    niedzielaWielkanocna,
    plus(niedzielaWielkanocna, 1), // Poniedziałek Wielkanocny
    plus(niedzielaWielkanocna, 49), // Zielone Świątki
    plus(niedzielaWielkanocna, 60), // Boże Ciało
  ])
  pamiecSwiat.set(rok, swieta)
  return swieta
}

/** Poniedziałek–piątek, który nie jest świętem ustawowym. */
export function czyDzienRoboczy(dzien: string): boolean {
  const dzienTygodnia = naDate(dzien).getUTCDay()
  if (dzienTygodnia === 0 || dzienTygodnia === 6) return false
  return !swietaWPolsce(Number(dzien.slice(0, 4))).has(dzien)
}

/** Dzisiejszy dzień w Polsce („RRRR-MM-DD”), niezależnie od strefy serwera. */
export function dzisWWarszawie(teraz: Date): string {
  return DZIS_W_WARSZAWIE.format(teraz)
}

/** Plan albo null, gdy sprzedawca nie podał, ile rzeczy drukuje dziennie (obowiązuje stały czas). */
export function planWysylki(argumenty: {
  teraz: Date
  sztukWKolejce: number
  dziennie: number | null
  odDni: number
}): PlanWysylki | null {
  const { teraz, sztukWKolejce, dziennie, odDni } = argumenty
  if (dziennie == null || !Number.isInteger(dziennie) || dziennie < 1) return null
  return { dzis: dzisWWarszawie(teraz), sztukWKolejce, dziennie, odDni }
}

const liczbaNieujemna = (n: number): number => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0)

/** Dzień wysyłki („RRRR-MM-DD”) zamówienia z `sztukZamowienia` rzeczami złożonego dziś. */
export function przewidywanaWysylka(plan: PlanWysylki, sztukZamowienia: number): string {
  const sztuk = liczbaNieujemna(plan.sztukWKolejce) + Math.max(1, liczbaNieujemna(sztukZamowienia))
  const dniDruku = Math.ceil(sztuk / Math.max(1, plan.dziennie))
  const dni = Math.min(MAKS_DNI_ROBOCZYCH, Math.max(dniDruku, liczbaNieujemna(plan.odDni), 1))
  let dzien = plan.dzis
  for (let policzone = 0; policzone < dni;) {
    dzien = plus(dzien, 1)
    if (czyDzienRoboczy(dzien)) policzone++
  }
  return dzien
}

/** „czwartku 17 grudnia”, z rokiem, gdy termin wypada w innym roku niż dziś. */
export function opisDnia(dzien: string, dzis: string): string {
  const data = naDate(dzien)
  const rok = dzien.slice(0, 4) === dzis.slice(0, 4) ? '' : ` ${dzien.slice(0, 4)}`
  return `${DZIEN_TYGODNIA_DOPELNIACZ[data.getUTCDay()]} ${DZIEN_I_MIESIAC.format(data)}${rok}`
}

/** Zdanie na stronie produktu i w formularzu zamówienia. */
export function zdanieOTerminie(dzien: string, dzis: string): string {
  return `Zamów dziś, wyślemy około ${opisDnia(dzien, dzis)}.`
}
