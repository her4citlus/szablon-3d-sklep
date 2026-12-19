/**
 * Czytanie ciała żądania z plikiem — jedyne miejsce, gdzie sklep przyjmuje multipart od gościa.
 * Trasa formularza omija limit ciała w proxy (`src/proxy.ts`: Next ucinałby w nim plik), więc te
 * same granice pilnuje tu endpoint, zanim cokolwiek trafi do parsera:
 * - Content-Length musi być podany i nie większy niż `MAKS_ZADANIE_BAJTY` (sprawdza endpoint przed
 *   czytaniem; Node i tak nie odda więcej bajtów, niż zapowiada nagłówek);
 * - czytanie liczy bajty i przerywa po przekroczeniu limitu oraz po `CZAS_CZYTANIA_MS`;
 * - najwyżej `MAKS_ROWNOCZESNIE` żądań z plikiem naraz (pamięć: każde trzyma ≤ 20 MB, a parser
 *   multipart drugą kopię).
 */
import { MAKS_ZADANIE_BAJTY } from './stale'

export const CZAS_CZYTANIA_MS = 60_000
export const MAKS_ROWNOCZESNIE = 2
/** Formularz ma 8 pól; więcej części w multipart to nadmiar. */
export const MAKS_CZESCI = 12

export type WynikCzytania =
  { ok: true; bufor: Buffer } | { ok: false; status: 400 | 408 | 413; komunikat: string }

let wToku = 0
/** Adresy, które właśnie przesyłają plik: jeden adres zajmuje najwyżej jedno miejsce. */
const adresyWToku = new Set<string>()

/**
 * Zajmuje miejsce na czytanie pliku; `null`, gdy wszystkie są zajęte albo ten adres już przesyła
 * plik (dwa wolne połączenia z jednego adresu nie zablokują formularza innym).
 */
export function zajmijMiejsce(kto?: string): (() => void) | null {
  if (wToku >= MAKS_ROWNOCZESNIE) return null
  if (kto && adresyWToku.has(kto)) return null
  wToku++
  if (kto) adresyWToku.add(kto)
  let zwolnione = false
  return () => {
    if (zwolnione) return
    zwolnione = true
    wToku--
    if (kto) adresyWToku.delete(kto)
  }
}

/**
 * Liczba części multipart policzona po granicach w surowym buforze — przed parserem, żeby 20 MB
 * drobnych części nie zamieniło się w miliony obiektów. Granica z nagłówka, bez cudzysłowów.
 */
export function policzCzesci(bufor: Buffer, typTresci: string): number | null {
  const granica = /boundary=(?:"([^"]{1,70})"|([^\s;]{1,70}))/i.exec(typTresci)
  const wartosc = granica?.[1] ?? granica?.[2]
  if (!wartosc) return null
  const znacznik = Buffer.from(`--${wartosc}`)
  let liczba = 0
  for (
    let i = bufor.indexOf(znacznik);
    i !== -1;
    i = bufor.indexOf(znacznik, i + znacznik.length)
  ) {
    liczba++
    if (liczba > MAKS_CZESCI + 1) break
  }
  // Ostatnia granica zamyka formularz, więc części jest o jedną mniej niż granic.
  return Math.max(0, liczba - 1)
}

const zaDuze = { ok: false, status: 413, komunikat: 'Plik jest za duży.' } as const

/** Czyta całe ciało do bufora z limitem bajtów i czasu (zamiast `req.formData()` bez granic). */
export async function czytajCialo(
  zadanie: Request,
  maks = MAKS_ZADANIE_BAJTY,
  czasMs = CZAS_CZYTANIA_MS,
): Promise<WynikCzytania> {
  if (!zadanie.body) return { ok: false, status: 400, komunikat: 'Brak danych formularza.' }
  const czytnik = zadanie.body.getReader()
  const kawalki: Uint8Array[] = []
  let razem = 0
  let zegar: ReturnType<typeof setTimeout> | undefined
  const koniecCzasu = new Promise<'czas'>((rozwiaz) => {
    zegar = setTimeout(() => rozwiaz('czas'), czasMs)
  })
  try {
    for (;;) {
      const porcja = await Promise.race([czytnik.read(), koniecCzasu])
      if (porcja === 'czas') {
        void czytnik.cancel().catch(() => undefined)
        return {
          ok: false,
          status: 408,
          komunikat: 'Przesyłanie trwało za długo. Spróbuj ponownie.',
        }
      }
      if (porcja.done) break
      razem += porcja.value.byteLength
      if (razem > maks) {
        void czytnik.cancel().catch(() => undefined)
        return zaDuze
      }
      kawalki.push(porcja.value)
    }
  } catch {
    return { ok: false, status: 400, komunikat: 'Przesyłanie przerwane. Spróbuj ponownie.' }
  } finally {
    clearTimeout(zegar)
  }
  return { ok: true, bufor: Buffer.concat(kawalki, razem) }
}

/** Parsuje multipart z bufora (parser Node/undici); `null` przy uszkodzonym albo zbyt rozbitym ciele. */
export async function formularzZBufora(bufor: Buffer, typTresci: string): Promise<FormData | null> {
  const czesciPrzed = policzCzesci(bufor, typTresci)
  if (czesciPrzed === null || czesciPrzed > MAKS_CZESCI) return null
  try {
    // Widok na ten sam bufor, bez kopii.
    const widok = new Uint8Array(bufor.buffer, bufor.byteOffset, bufor.byteLength)
    const dane = await new Response(widok, {
      headers: { 'content-type': typTresci },
    }).formData()
    let czesci = 0
    for (const _ of dane.keys()) {
      if (++czesci > MAKS_CZESCI) return null
    }
    return dane
  } catch {
    return null
  }
}
