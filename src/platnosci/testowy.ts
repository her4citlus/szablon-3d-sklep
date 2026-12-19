/**
 * Dostawca testowy: udaje bramkę płatności z podpisanym webhookiem. Do testów i pokazów.
 *
 * - Działa tylko, gdy `NODE_ENV` to dokładnie `development` albo `test`, w `.env` jest jawna flaga
 *   `PLATNOSCI_TESTOWE=1` i `PLATNOSCI_TESTOWE_SEKRET` (min. 16 znaków). W każdym innym przypadku
 *   rejestr go nie zwraca, a jego endpointy odpowiadają 404.
 * - `rozpocznij` przekierowuje na `/api/platnosci/testowy/bramka?platnosc=<id>` (prosta strona
 *   z przyciskami „Zapłać” / „Odrzuć”), skąd `POST /api/platnosci/testowy/zaplac` wysyła do sklepu
 *   webhook podpisany HMAC-SHA256 (nagłówek `x-testowy-podpis: t=<sekundy>,v1=<hex>`).
 */
import { randomUUID } from 'crypto'

import { czyDostawcaTestowyDozwolony } from '@/lib/bezpieczenstwo/srodowisko.mjs'

import { podpiszHmac, sprawdzPodpisHmac } from './podpis'
import type { DostawcaPlatnosci, ZdarzeniePlatnosci } from './typy'

export const NAGLOWEK_PODPISU_TESTOWEGO = 'x-testowy-podpis'

export interface ZdarzenieTestowe {
  id: string
  typ: 'platnosc.oplacona' | 'platnosc.nieudana'
  idPlatnosci: string
  kwotaGrosze: number
  waluta: string
}

const sekret = (): string => process.env.PLATNOSCI_TESTOWE_SEKRET?.trim() ?? ''

/** Czy dostawca testowy może działać w tym środowisku (tryb development/test + flaga). */
export const czyTestowyDozwolony = (): boolean => czyDostawcaTestowyDozwolony()

/** Ciało i nagłówek webhooka testowego (używa go bramka testowa i testy). */
export function podpisaneZdarzenieTestowe(
  zdarzenie: Omit<ZdarzenieTestowe, 'id'> & { id?: string },
  sekretPodpisu = sekret(),
): { cialo: string; naglowek: string } {
  const cialo = JSON.stringify({ id: zdarzenie.id ?? `evt_test_${randomUUID()}`, ...zdarzenie })
  return { cialo, naglowek: podpiszHmac(sekretPodpisu, cialo) }
}

function odczytajZdarzenie(surowe: string): ZdarzenieTestowe | null {
  try {
    const dane = JSON.parse(surowe) as Partial<ZdarzenieTestowe>
    if (
      typeof dane.id === 'string' &&
      (dane.typ === 'platnosc.oplacona' || dane.typ === 'platnosc.nieudana') &&
      typeof dane.idPlatnosci === 'string' &&
      Number.isInteger(dane.kwotaGrosze) &&
      typeof dane.waluta === 'string'
    ) {
      return dane as ZdarzenieTestowe
    }
  } catch {
    // niepoprawny JSON — traktujemy jak nieprawidłowe zdarzenie
  }
  return null
}

export const dostawcaTestowy: DostawcaPlatnosci = {
  id: 'testowy',
  nazwa: 'Płatność testowa',
  opis: 'Udawana bramka do sprawdzenia sklepu. Pieniądze nie są pobierane. Niedostępna w produkcji.',
  czySkonfigurowany: () => czyTestowyDozwolony() && sekret().length >= 16,
  async rozpocznij(z) {
    const idPlatnosci = `test_${randomUUID()}`
    const adres = `${z.adresSklepu}/api/platnosci/testowy/bramka?platnosc=${encodeURIComponent(idPlatnosci)}`
    return { rodzaj: 'przekierowanie', adres, idPlatnosci }
  },
  async zweryfikujWebhook(surowe, naglowki): Promise<ZdarzeniePlatnosci | null> {
    if (!czyTestowyDozwolony()) return null
    if (!sprawdzPodpisHmac(sekret(), surowe, naglowki.get(NAGLOWEK_PODPISU_TESTOWEGO))) return null
    const zdarzenie = odczytajZdarzenie(surowe)
    if (!zdarzenie) return null
    return {
      rodzaj: zdarzenie.typ === 'platnosc.oplacona' ? 'oplacona' : 'nieudana',
      idPlatnosci: zdarzenie.idPlatnosci,
      kwotaGrosze: zdarzenie.kwotaGrosze,
      waluta: zdarzenie.waluta,
      idZdarzenia: zdarzenie.id,
    }
  },
}
