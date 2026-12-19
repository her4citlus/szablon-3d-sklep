import type { Metadata } from 'next'

import { UkladWejscia } from '@/components/sklep/konto/UkladWejscia'
import { Wylogowanie } from '@/components/sklep/konto/Wylogowanie'
import { zalogowanyKlient } from '@/lib/sklep/konto'

export const metadata: Metadata = {
  title: 'Wylogowanie',
  robots: { index: false },
}

/** Pytanie o wylogowanie; samo wejście na stronę nikogo nie wylogowuje. */
export default async function Wyloguj() {
  const { klient } = await zalogowanyKlient()
  return (
    <UkladWejscia tytul="Wylogowanie" wstep="Na wspólnym komputerze zawsze się wylogowuj.">
      <Wylogowanie zalogowany={Boolean(klient)} />
    </UkladWejscia>
  )
}
