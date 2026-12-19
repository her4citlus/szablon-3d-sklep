/**
 * Fakty o działaniu sklepu potrzebne w dokumentach, a niedostępne w publicznych ustawieniach
 * (`pobierzUstawienia`): np. czy powiadomienia o zamówieniach idą na Discord. Sam adres webhooka
 * jest sekretem — na stronę trafia tylko „tak/nie”. Wynik z cache pod znacznikiem sklepu
 * (każda zmiana w panelu go czyści).
 */
import configPromise from '@payload-config'
import { unstable_cache } from 'next/cache'
import { getPayload } from 'payload'

import { ZNACZNIK_SKLEPU } from './odswiezanie'

export interface FaktyDokumentow {
  /** Czy w Ustawieniach (Powiadomienia) jest adres webhooka Discord. */
  powiadomieniaDiscord: boolean
}

const faktyZCache = unstable_cache(
  async (): Promise<FaktyDokumentow> => {
    const payload = await getPayload({ config: configPromise })
    const ustawienia = await payload.findGlobal({
      slug: 'ustawienia-sklepu',
      depth: 0,
      overrideAccess: true,
    })
    return { powiadomieniaDiscord: Boolean(ustawienia.powiadomienia?.webhookDiscord?.trim()) }
  },
  ['sklep', 'fakty-dokumentow', '1'],
  { tags: [ZNACZNIK_SKLEPU] },
)

export function pobierzFaktyDokumentow(): Promise<FaktyDokumentow> {
  return faktyZCache()
}
