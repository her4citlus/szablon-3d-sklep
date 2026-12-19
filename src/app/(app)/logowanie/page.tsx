import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { FormularzLogowania } from '@/components/sklep/konto/FormularzLogowania'
import { UkladWejscia } from '@/components/sklep/konto/UkladWejscia'
import { zalogowanyKlient } from '@/lib/sklep/konto'
import { powrotZParametrow } from '@/lib/sklep/powrot'

type ParametryAdresu = Promise<Record<string, string | string[] | undefined>>

export const metadata: Metadata = {
  title: 'Logowanie',
  description: 'Zaloguj się, żeby zobaczyć zamówienia i zapisane adresy.',
  robots: { index: false },
}

export default async function Logowanie({ searchParams }: { searchParams: ParametryAdresu }) {
  const powrot = powrotZParametrow(await searchParams)
  const { klient } = await zalogowanyKlient()
  if (klient) redirect(powrot)

  return (
    <UkladWejscia
      tytul="Logowanie"
      wstep="Na koncie widzisz swoje zamówienia i ich stan, a zapisany adres podstawiamy przy kolejnych zakupach."
    >
      <FormularzLogowania powrot={powrot} />
    </UkladWejscia>
  )
}
