import { readFile, rm } from 'node:fs/promises'

import { PLIK_PLATNOSCI_PRZED, apiAdmina } from './administrator'

/**
 * Po przebiegu testów dodatkowych: przywraca dane do przelewu sprzed przebiegu (jeśli
 * `przygotowanie-dodatkowe.ts` je zmieniło) i usuwa plik z poprzednimi danymi.
 */
export default async function sprzatanie(): Promise<void> {
  let zapisane: { zmieniono: boolean; platnosci?: Record<string, string> }
  try {
    zapisane = JSON.parse(await readFile(PLIK_PLATNOSCI_PRZED, 'utf8'))
  } catch {
    // Przygotowanie padło przed zapisem pliku — nic nie zmieniło, nie ma czego przywracać.
    return
  }
  if (zapisane.zmieniono) {
    const api = await apiAdmina()
    try {
      const odp = await api.post('/api/globals/ustawienia-sklepu', {
        data: { platnosci: zapisane.platnosci },
      })
      if (odp.status() !== 200) {
        throw new Error(`Przywrócenie danych do przelewu zwróciło HTTP ${odp.status()}`)
      }
    } finally {
      await api.dispose()
    }
  }
  await rm(PLIK_PLATNOSCI_PRZED, { force: true })
}
