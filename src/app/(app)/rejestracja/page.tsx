import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { FormularzRejestracji } from '@/components/sklep/konto/FormularzRejestracji'
import { UkladWejscia } from '@/components/sklep/konto/UkladWejscia'
import { zalogowanyKlient } from '@/lib/sklep/konto'
import { powrotZParametrow } from '@/lib/sklep/powrot'

type ParametryAdresu = Promise<Record<string, string | string[] | undefined>>

export const metadata: Metadata = {
  title: 'Załóż konto',
  description: 'Konto w sklepie: historia zamówień i zapisane adresy dostawy.',
  robots: { index: false },
}

export default async function Rejestracja({ searchParams }: { searchParams: ParametryAdresu }) {
  const powrot = powrotZParametrow(await searchParams)
  const { klient } = await zalogowanyKlient()
  if (klient) redirect(powrot)

  return (
    <UkladWejscia
      tytul="Załóż konto"
      wstep="Konto nie jest potrzebne do zakupów. Przydaje się, gdy chcesz śledzić zamówienia i nie wpisywać adresu za każdym razem."
    >
      <FormularzRejestracji powrot={powrot} />
    </UkladWejscia>
  )
}
