import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)
import { MAKS_CIALO_SESJI } from './src/lib/bezpieczenstwo/limitCiala'

const NEXT_PUBLIC_SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000'

const DEV = process.env.NODE_ENV === 'development'
// Wymuszanie HTTPS tylko, gdy sklep faktycznie działa pod https (lokalny `pnpm start` jest na http).
const HTTPS = NEXT_PUBLIC_SERVER_URL.startsWith('https://')

/**
 * Content-Security-Policy dla witryny i panelu Payload (bez nonce — strony mogą być statyczne).
 * Każdy wyjątek ponad 'self' ma powód:
 * - script-src 'unsafe-inline': Next (App Router) wstrzykuje skrypty inline z danymi RSC; bez nonce
 *   nie da się ich wymienić z nazwy. 'unsafe-eval' tylko w trybie dev (React/HMR, zalecenie Next).
 * - script-src 'wasm-unsafe-eval': WebAssembly (dekodery modeli 3D w <model-viewer>), bez zwykłego eval.
 *   Sam <model-viewer> jest w paczce npm i idzie w skryptach witryny, więc nie ma wyjątku dla CDN.
 * - style-src 'unsafe-inline': panel Payload i Next wstawiają style inline.
 * - img-src blob: data:: tekstury modeli GLB (model-viewer tworzy z nich adresy blob:), ikony data:.
 * - connect-src blob: data:: model-viewer pobiera model i tekstury jako blob/data. Dekodery modeli
 *   skompresowanych (Draco/KTX2) idą z sklepu (public/dekodery, ustawione w Model3D.tsx), nie z gstatic.com.
 * - worker-src blob:: dekodery modeli działają w Web Workerach tworzonych z blob:.
 * - frame-ancestors 'none': nikt nie osadza sklepu w ramce (podgląd na żywo w panelu usunięto w XII 2026).
 * - form-action 'self': formularze tylko do sklepu (płatności Stripe/P24/PayU to przekierowania, nie formularze).
 * - ws: tylko w dev (odświeżanie na żywo).
 * Tylko pod /admin dodatkowo:
 * - img-src https://www.gravatar.com: awatary użytkowników w panelu Payload (witryna ich nie pokazuje).
 * Bez wyjątku dla https://cdn.jsdelivr.net: edytor Monaco (pobierany stamtąd) pokazują tylko pola
 * `code`/`json`, a panel ich nie ma (pilnuje tests/int/bezpieczenstwo/csp.int.spec.ts).
 * Dlaczego bez nonce i z 'unsafe-inline': docs/WDROZENIE.md, rozdział o nagłówkach bezpieczeństwa.
 */
const AWATARY_PANELU = 'https://www.gravatar.com'

interface WyjatkiCsp {
  /** Dodatkowe źródła obrazków. */
  obrazy?: string[]
}

const dopisz = (zrodla: string[] = []): string => (zrodla.length ? ` ${zrodla.join(' ')}` : '')

function csp({ obrazy }: WyjatkiCsp = {}): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${DEV ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data:${dopisz(obrazy)}`,
    "font-src 'self' data:",
    `connect-src 'self' blob: data:${DEV ? ' ws: wss:' : ''}`,
    "worker-src 'self' blob:",
    "media-src 'self' blob:",
    "frame-src 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(HTTPS ? ['upgrade-insecure-requests'] : []),
  ].join('; ')
}

const NAGLOWKI_BEZPIECZENSTWA = [
  { key: 'Content-Security-Policy', value: csp() },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  ...(HTTPS
    ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]
    : []),
]

const nextConfig: NextConfig = {
  experimental: {
    // Next kopiuje do pamięci ciało każdego żądania objętego proxy (src/proxy.ts) i ucina je po tym
    // progu (domyślnie 10 MB). Proxy przepuszcza najwyżej MAKS_CIALO_SESJI (większe odrzuca 413),
    // więc nic przepuszczonego nie zostanie ucięte, a odrzucane żądanie nie zajmie więcej pamięci.
    // Przesyłanie plików omija proxy (matcher), więc tego progu nie dotyczy.
    proxyClientMaxBodySize: MAKS_CIALO_SESJI,
  },
  // Temporarily required on Windows until Next.js fixes Turbopack Sass resolution.
  // See: https://github.com/vercel/next.js/issues/86431
  sassOptions: {
    loadPaths: ['./node_modules/@payloadcms/ui/dist/scss/'],
  },
  images: {
    localPatterns: [
      {
        pathname: '/api/media/file/**',
      },
    ],
    // 75 = domyślna jakość Next (miniatury 64 px); duże zdjęcia podają jawnie 90 albo 100.
    qualities: [75, 90, 100],
    // Zoptymalizowane zdjęcie trzymane co najmniej dobę (domyślnie 4 h). To samo co CACHE_MINIATUR_S
    // w src/lib/bezpieczenstwo/pliki.ts — tu liczba, żeby konfiguracja nie ciągnęła modułów Payload.
    // Nowe zdjęcie o tej samej nazwie pliku pojawi się najpóźniej po dobie (Next nie unieważnia cache).
    minimumCacheTTL: 24 * 60 * 60,
    remotePatterns: [
      ...[NEXT_PUBLIC_SERVER_URL /* 'https://example.com' */].map((item) => {
        const url = new URL(item)

        return {
          hostname: url.hostname,
          protocol: url.protocol.replace(':', '') as 'http' | 'https',
        }
      }),
    ],
  },
  async headers() {
    // Przy tym samym kluczu wygrywa późniejsza reguła, więc panel nadpisuje CSP witryny.
    return [
      { source: '/:path*', headers: NAGLOWKI_BEZPIECZENSTWA },
      {
        source: '/admin/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: csp({ obrazy: [AWATARY_PANELU] }),
          },
        ],
      },
      {
        // Potwierdzenie zamówienia ma token dostępu w adresie: nie zapisuj strony w pamięci
        // podręcznej i nie wysyłaj jej adresu w nagłówku Referer (audyt A-17).
        source: '/zamowienie/:id',
        headers: [
          { key: 'Cache-Control', value: 'no-store' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      },
      {
        // To samo dla strony nowego hasła: jednorazowy token resetu jest w adresie.
        source: '/reset-hasla/:token',
        headers: [
          { key: 'Cache-Control', value: 'no-store' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      },
    ]
  },
  poweredByHeader: false,
  reactStrictMode: true,
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
  turbopack: {
    root: path.resolve(dirname),
  },
}

export default withPayload(nextConfig)
