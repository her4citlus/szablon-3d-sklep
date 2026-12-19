import configPromise from '@payload-config'
import type { Metadata } from 'next'
import { getPayload } from 'payload'

import { FormularzResetu } from '@/components/sklep/konto/FormularzResetu'
import { NiewaznyOdnosnikResetu } from '@/components/sklep/konto/NiewaznyOdnosnikResetu'
import { UkladWejscia } from '@/components/sklep/konto/UkladWejscia'
import { czyTokenResetuWazny } from '@/lib/sklep/resetHasla'

export const metadata: Metadata = {
  title: 'Nowe hasło',
  description: 'Ustaw nowe hasło do konta.',
  robots: { index: false, follow: false },
  // Token jest w adresie: nie wysyłamy go dalej w nagłówku Referer.
  referrer: 'no-referrer',
}

interface WlasciwosciStrony {
  params: Promise<{ token: string }>
}

export default async function ResetHasla({ params }: WlasciwosciStrony) {
  const { token } = await params
  // Formularz tylko dla ważnego odnośnika; inaczej jedna strona dla każdego powodu (bez 404).
  const wazny = await czyTokenResetuWazny(await getPayload({ config: configPromise }), token)
  if (!wazny) return <NiewaznyOdnosnikResetu />
  return (
    <UkladWejscia
      tytul="Nowe hasło"
      wstep="Ustaw nowe hasło do konta. Po zapisaniu od razu Cię zalogujemy."
    >
      <FormularzResetu token={token} />
    </UkladWejscia>
  )
}
