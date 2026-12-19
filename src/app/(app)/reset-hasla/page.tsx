import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { NiewaznyOdnosnikResetu } from '@/components/sklep/konto/NiewaznyOdnosnikResetu'
import { tokenResetuZAdresu } from '@/lib/sklep/resetHasla'

export const metadata: Metadata = {
  title: 'Nowe hasło',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

interface WlasciwosciStrony {
  searchParams: Promise<{ token?: string | string[] }>
}

/**
 * `/reset-hasla?token=…` — odnośnik w innym zapisie (np. przepisany ręcznie albo z poczty, która
 * zmieniła adres). Token w poprawnym formacie przechodzi na właściwą stronę `/reset-hasla/<token>`
 * (ona sprawdza ważność i ma nagłówki `no-store`/`no-referrer`); reszta od razu widzi, że odnośnik
 * nie działa.
 */
export default async function ResetHaslaZParametru({ searchParams }: WlasciwosciStrony) {
  const token = tokenResetuZAdresu((await searchParams).token)
  if (token) redirect(`/reset-hasla/${token}`)
  return <NiewaznyOdnosnikResetu />
}
