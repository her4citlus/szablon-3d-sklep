import configPromise from '@payload-config'
import type { MetadataRoute } from 'next'
import { getPayload } from 'payload'

import { zapytajDaneMapy, zbudujMapeWitryny } from '@/lib/sklep/mapaWitryny'
import { getServerSideURL } from '@/utilities/getURL'

/**
 * `/sitemap.xml` (konwencja Next: `app/sitemap.ts`). Odświeżana co godzinę, więc nowy produkt
 * trafia do mapy bez ponownego budowania sklepu. Adres bazowy ten sam co w linkach e-maili.
 */
export const revalidate = 3600

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const payload = await getPayload({ config: configPromise })
  return zbudujMapeWitryny(getServerSideURL(), await zapytajDaneMapy(payload))
}
