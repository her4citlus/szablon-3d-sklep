/**
 * Limity rozmiaru ciała żądań do `/api/*`, sprawdzane w proxy Next (`src/proxy.ts`) po nagłówku
 * Content-Length, zanim Payload cokolwiek wczyta. Payload przy każdym wbudowanym POST/PATCH/PUT
 * czyta CAŁE ciało (JSON: `req.text()` + `JSON.parse`, multipart: busboy) jeszcze przed kontrolą
 * dostępu — bez limitu niezalogowany mógłby słać duże żądania na dowolną kolekcję.
 *
 * Progi:
 * - 64 KB — domyślnie (witryna wysyła małe JSON-y: koszyk, konto, zamówienie);
 * - 1 MB — `/api/platnosci/` (webhooki operatorów; ten sam próg co `MAKS_ROZMIAR_WEBHOOKA`);
 * - 2 MB — żądania z ważną sesją (podpis tokenu Payload sprawdzony kluczem z PAYLOAD_SECRET).
 *   Panel zapisuje dokument jako multipart z polem `_payload` (JSON całego dokumentu), a „przywróć
 *   opublikowaną” wysyła cały dokument jako JSON — produkt z długim opisem w edytorze albo
 *   ustawienia sklepu potrafią przekroczyć 64 KB. Payload i tak tnie pole `_payload` na 1 MB
 *   (busboy `fieldSize` w `upload.limits`), więc 2 MB to zapas na narzut multipart, nie nowa furtka.
 *
 * Poza proxy: multipart pisany małymi literami (`multipart/form-data…`, tak wysyła każda
 * przeglądarka) na trasach przesyłania plików (`/api/media`, `/api/modele3d`). Matcher proxy
 * (`src/proxy.ts`) tych żądań nie obejmuje, bo Next kopiuje ciało każdego żądania objętego proxy do
 * pamięci i UCINA je po `experimental.proxyClientMaxBodySize` (next.config.ts) — model 3D do 30 MB
 * doszedłby ucięty. Limity plików z `pliki.ts` działają dopiero PO sparsowaniu całego żądania,
 * więc same niczego nie chronią: chroni je bramka `src/lib/bezpieczenstwo/przesylanie.ts` (multipart
 * na kolekcje plików tylko od administratora, bez czytania ciała) i limity `upload` w
 * `payload.config.ts` (jeden plik, całe żądanie do rozmiaru modelu + 1 MB, 20 s bez danych).
 * Ten sam typ pisany inaczej („Multipart/…”) trafia do proxy i dostaje zwykły próg z tej funkcji;
 * Payload rozpoznaje multipart z rozróżnieniem wielkości liter, więc takiego ciała i tak nie parsuje.
 * Wszystko, co proxy przepuszcza, mieści się w jego buforze (próg = `MAKS_CIALO_SESJI`).
 *
 * Sesja liczy się tylko z poprawnym podpisem i datą ważności; sama obecność ciasteczka nic nie daje.
 * Proxy nie sprawdza roli (rola nie jest zapisana w tokenie), więc zalogowany klient też dostaje
 * wyższy próg — nadal ograniczony, a zapis i tak odrzuci kontrola dostępu Payload.
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

export const MAKS_CIALO_JSON = 64 * 1024
export const MAKS_CIALO_PLATNOSCI = 1024 * 1024
export const MAKS_CIALO_SESJI = 2 * 1024 * 1024

const PRZEDROSTEK_PLATNOSCI = '/api/platnosci/'
/** Nazwa ciasteczka sesji Payload: `${cookiePrefix}-token`, domyślny prefiks „payload”. */
export const CIASTECZKO_SESJI = 'payload-token'

export interface ZadanieDoLimitu {
  sciezka: string
  /** Typ treści nie zmienia progu (multipart na trasy plików omija proxy — opis wyżej). */
  typTresci: string | null
  zalogowany: boolean
}

/** Największy dozwolony Content-Length w bajtach dla żądania, które dotarło do proxy. */
export function limitCiala({ sciezka, zalogowany }: ZadanieDoLimitu): number {
  if (sciezka.startsWith(PRZEDROSTEK_PLATNOSCI)) return MAKS_CIALO_PLATNOSCI
  return zalogowany ? MAKS_CIALO_SESJI : MAKS_CIALO_JSON
}

/** Klucz HMAC tokenów, wyprowadzany tak samo jak w Payload (`payload/dist/index.js`). */
function kluczSesji(): Buffer | null {
  const sekret = process.env.PAYLOAD_SECRET?.trim()
  if (!sekret) return null
  return Buffer.from(createHash('sha256').update(sekret).digest('hex').slice(0, 32), 'utf8')
}

function czescJson(czesc: string): Record<string, unknown> | null {
  try {
    const wartosc: unknown = JSON.parse(Buffer.from(czesc, 'base64url').toString('utf8'))
    return wartosc && typeof wartosc === 'object' ? (wartosc as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/**
 * Czy token JWT ma poprawny podpis HS256 kluczem Payload i nie wygasł.
 *
 * Świadome uproszczenie: proxy nie sprawdza `sid` (sesji konta w bazie), bo nie ma do niej dostępu.
 * Token wylogowanej sesji (np. skopiowany wcześniej z ciasteczka) daje więc do swojego `exp` wyższy
 * próg ciała (`MAKS_CIALO_SESJI`) — i nic więcej: Payload przy samym żądaniu sprawdza sesję i takiego
 * użytkownika nie uzna, a bramka przesyłania plików (`przesylanie.ts`) używa `payload.auth`.
 */
export function sesjaZPodpisem(token: string, teraz = Date.now()): boolean {
  const czesci = token.split('.')
  if (czesci.length !== 3) return false
  const [naglowek, tresc, podpis] = czesci as [string, string, string]
  const klucz = kluczSesji()
  if (!klucz || czescJson(naglowek)?.alg !== 'HS256') return false
  const oczekiwany = createHmac('sha256', klucz).update(`${naglowek}.${tresc}`).digest()
  const podany = Buffer.from(podpis, 'base64url')
  if (podany.length !== oczekiwany.length || !timingSafeEqual(podany, oczekiwany)) return false
  const wygasa = czescJson(tresc)?.exp
  return typeof wygasa === 'number' && wygasa * 1000 > teraz
}

/** Token z ciasteczka sesji albo z nagłówka `Authorization: JWT|Bearer <token>`. */
export function tokenZZadania(naglowki: Headers, ciasteczko: string | undefined): string | null {
  if (ciasteczko) return ciasteczko
  const autoryzacja = naglowki.get('authorization')?.trim() ?? ''
  const dopasowanie = /^(?:JWT|Bearer)\s+(\S+)$/i.exec(autoryzacja)
  return dopasowanie?.[1] ?? null
}
