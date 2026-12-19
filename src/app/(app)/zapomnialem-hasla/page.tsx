import type { Metadata } from 'next'

import { FormularzPrzypomnienia } from '@/components/sklep/konto/FormularzPrzypomnienia'
import { UkladWejscia } from '@/components/sklep/konto/UkladWejscia'

export const metadata: Metadata = {
  title: 'Nie pamiętasz hasła',
  description: 'Wyślemy link do ustawienia nowego hasła.',
  robots: { index: false },
}

export default function ZapomnialemHasla() {
  return (
    <UkladWejscia
      tytul="Nie pamiętasz hasła"
      wstep="Podaj e-mail konta. Wyślemy na niego link, pod którym ustawisz nowe hasło."
    >
      <FormularzPrzypomnienia />
    </UkladWejscia>
  )
}
