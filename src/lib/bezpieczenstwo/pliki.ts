/**
 * Kontrola wgrywanych plików (oprócz `mimeTypes` w konfiguracji kolekcji):
 * limit rozmiaru na kolekcję i sprawdzenie nagłówka GLB. Oba działają dopiero po sparsowaniu
 * całego żądania; wcześniej chronią: bramka `przesylanie.ts` (tylko administrator) i limity parsera
 * w `upload` w `payload.config.ts` (jeden plik do `MAKS_GLB_BAJTY`, całe żądanie + 1 MB, 20 s).
 */
import { APIError, type CollectionBeforeOperationHook } from 'payload'

/** Obrazy w galerii produktu (JPEG, PNG, WebP, AVIF). SVG celowo nie — może zawierać skrypty. */
export const TYPY_OBRAZOW = ['image/jpeg', 'image/png', 'image/webp', 'image/avif']
export const MAKS_OBRAZ_BAJTY = 8 * 1024 * 1024
export const MAKS_GLB_BAJTY = 30 * 1024 * 1024

const MB = (bajty: number) => Math.round(bajty / 1024 / 1024)

export const limitRozmiaru =
  (maksBajtow: number): CollectionBeforeOperationHook =>
  ({ args, operation, req }) => {
    if (
      (operation === 'create' || operation === 'update') &&
      req.file &&
      req.file.size > maksBajtow
    ) {
      throw new APIError(`Plik jest za duży (limit ${MB(maksBajtow)} MB).`, 413, undefined, true)
    }
    return args
  }

const DOBA_S = 24 * 60 * 60
/**
 * Jak długo przeglądarka trzyma zdjęcie albo model bez pytania serwera (1 doba), a potem jeszcze
 * do 7 dni pokazuje zapamiętany plik, pobierając nowy w tle. Bez `immutable`: adresy plików nie
 * mają znacznika wersji, a po usunięciu zdjęcia i wgraniu innego o tej samej nazwie adres się
 * powtarza — po co najwyżej dobie klienci widzą nowy plik.
 */
export const CACHE_PLIKU_PUBLICZNEGO = `public, max-age=${DOBA_S}, stale-while-revalidate=${7 * DOBA_S}`
/** Minimalny czas przechowania zoptymalizowanego zdjęcia przez Next (`images.minimumCacheTTL`). */
export const CACHE_MINIATUR_S = DOBA_S

/**
 * `upload.modifyResponseHeaders` dla kolekcji z PUBLICZNYM odczytem (`read: () => true`): Payload
 * woła go tylko po udanym sprawdzeniu dostępu, przy odpowiedzi 200/206 z plikiem (i przy 416).
 * Kolekcji z plikami dostępnymi po zalogowaniu NIE wolno go podpinać — `public` pozwala zapisać plik
 * pośrednikom (CDN, proxy firmowe). Pilnuje tego tests/int/bezpieczenstwo/cachePlikow.int.spec.ts.
 */
export const naglowkiPlikuPublicznego = ({ headers }: { headers: Headers }): Headers => {
  const wynik = new Headers(headers)
  // 416 (zły zakres bajtów) nie powinien zostać zapamiętany jako odpowiedź na ten adres.
  if (!wynik.get('Content-Range')?.startsWith('bytes */')) {
    wynik.set('Cache-Control', CACHE_PLIKU_PUBLICZNEGO)
  }
  return wynik
}

/** GLB zaczyna się od bajtów „glTF” (0x46546C67 little-endian), wersja 2. */
export const tylkoGlb: CollectionBeforeOperationHook = ({ args, operation, req }) => {
  if ((operation === 'create' || operation === 'update') && req.file) {
    const dane = req.file.data
    const naglowek = dane && dane.length >= 8 ? dane.subarray(0, 4).toString('latin1') : ''
    const wersja = dane && dane.length >= 8 ? dane.readUInt32LE(4) : 0
    if (naglowek !== 'glTF' || wersja !== 2 || !/\.glb$/i.test(req.file.name)) {
      throw new APIError(
        'Dozwolone są tylko modele w formacie GLB (glTF 2.0, plik .glb).',
        400,
        undefined,
        true,
      )
    }
  }
  return args
}
