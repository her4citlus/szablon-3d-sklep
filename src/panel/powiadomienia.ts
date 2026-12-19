/**
 * `POST /api/panel/discord/proba` — wiadomość próbna na webhook Discord z Ustawień sklepu
 * (przycisk w zakładce Powiadomienia). Tylko administrator (`./dostep.ts`); adres webhooka nie
 * wraca w odpowiedzi ani nie trafia do logu.
 */
import type { PayloadRequest } from 'payload'

import { wyslijProbeNaDiscord, type PowodDiscord } from '@/lib/zamowienie/discord'
import { bladPanelu, odpowiedzPanelu, wymagajAdministratora } from './dostep'

const KOMUNIKATY: Record<Exclude<PowodDiscord, 'nadano'>, string> = {
  'brak-adresu': 'Najpierw wklej adres webhooka Discord i zapisz ustawienia.',
  'zly-adres':
    'Zapisany adres nie jest adresem webhooka Discord. Skopiuj go z Discorda jeszcze raz.',
  blad: 'Discord nie przyjął wiadomości. Sprawdź, czy webhook nie został usunięty, i skopiuj adres jeszcze raz.',
}

export async function obsluzProbeDiscord(req: PayloadRequest): Promise<Response> {
  const administrator = wymagajAdministratora(req)
  if (administrator instanceof Response) return administrator

  const wynik = await wyslijProbeNaDiscord(req.payload)
  if (wynik.powod === 'nadano') {
    return odpowiedzPanelu({ komunikat: 'Wysłano. Sprawdź kanał na Discordzie.' })
  }
  return bladPanelu(wynik.powod === 'blad' ? 502 : 400, KOMUNIKATY[wynik.powod])
}
