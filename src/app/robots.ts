import type { MetadataRoute } from 'next'

import { regulyRobotow } from '@/lib/sklep/robots'
import { getServerSideURL } from '@/utilities/getURL'

/**
 * Reguły w src/lib/sklep/robots.ts: zdjęcia spod /api/media/file/ dozwolone, kopia lokalna zakryta.
 * Mapa witryny: `./sitemap.ts`.
 */
export default function robots(): MetadataRoute.Robots {
  const adres = getServerSideURL()
  return { rules: regulyRobotow(adres), sitemap: `${adres}/sitemap.xml` }
}
