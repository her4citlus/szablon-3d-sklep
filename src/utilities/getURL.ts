import { adresSklepu } from '@/lib/bezpieczenstwo/srodowisko.mjs'

import { canUseDOM } from './canUseDOM'

/** Adres sklepu bez ukośnika na końcu — to samo źródło co CORS/CSRF w konfiguracji Payload. */
export const getServerSideURL = (): string => adresSklepu()

export const getClientSideURL = () => {
  if (canUseDOM) {
    const protocol = window.location.protocol
    const domain = window.location.hostname
    const port = window.location.port

    return `${protocol}//${domain}${port ? `:${port}` : ''}`
  }

  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  }

  return process.env.NEXT_PUBLIC_SERVER_URL || ''
}
