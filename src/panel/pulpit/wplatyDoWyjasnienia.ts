/**
 * Sekcja pulpitu „Płatności do wyjaśnienia”: anulowane zamówienia, na które wpłata przyszła po
 * anulowaniu (znacznik ustawia obsługa webhooków płatności, a zeruje przywrócenie do „Opłacone”).
 *
 * PODPIĘCIE — jedyne miejsce do zmiany: wpisz w `pole` nazwę pola kolekcji `orders`, które niesie
 * znacznik (np. `'wplataDoWyjasnienia'` albo ścieżkę `'platnosc.doWyjasnienia'`). Pole może być
 * polem wyboru, datą albo tekstem — liczy się każda niepusta wartość. Dopóki jest `null` albo pola
 * nie ma w konfiguracji kolekcji, sekcja się nie pokazuje i baza nie jest pytana.
 */
import type { FlattenedField, Payload } from 'payload'

import type { Order } from '@/payload-types'

export const WPLATA_DO_WYJASNIENIA: { pole: string | null } = {
  pole: 'wplataDoWyjasnienia.otrzymanoO',
}

const MAKS_WPLAT = 20

export interface WplataDoWyjasnienia {
  id: number | string
  numer: string
  kwotaGrosze: number
  klient: string
  /** Wartość znacznika, jeśli jest tekstem (np. opis albo data); inaczej null. */
  opis: string | null
}

function wartoscPola(zamowienie: Order, sciezka: string): unknown {
  return sciezka
    .split('.')
    .reduce<unknown>(
      (obiekt, klucz) =>
        obiekt && typeof obiekt === 'object'
          ? (obiekt as Record<string, unknown>)[klucz]
          : undefined,
      zamowienie,
    )
}

const czyUstawione = (wartosc: unknown): boolean =>
  wartosc !== null && wartosc !== undefined && wartosc !== false && wartosc !== ''

export function wplataZ(zamowienie: Order, sciezka: string): WplataDoWyjasnienia | null {
  const wartosc = wartoscPola(zamowienie, sciezka)
  if (!czyUstawione(wartosc)) return null
  const adres = zamowienie.shippingAddress
  return {
    id: zamowienie.id,
    numer: zamowienie.numer ?? String(zamowienie.id),
    kwotaGrosze: zamowienie.amount ?? 0,
    klient:
      [adres?.firstName, adres?.lastName].filter(Boolean).join(' ') ||
      zamowienie.customerEmail ||
      'Klient',
    opis: typeof wartosc === 'string' ? opisZnacznika(wartosc) : null,
  }
}

const DATA_WPLATY = new Intl.DateTimeFormat('pl-PL', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Warsaw',
})

/** Znacznik będący datą (ISO) pokazujemy po polsku; każdy inny tekst bez zmian. */
function opisZnacznika(wartosc: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T/.test(wartosc)) return wartosc
  const data = new Date(wartosc)
  return Number.isNaN(data.getTime()) ? wartosc : `wpłata ${DATA_WPLATY.format(data)}`
}

/** Pole wskazane ścieżką (także wewnątrz grupy) albo null, gdy kolekcja go nie ma. */
function znajdzPole(pola: readonly FlattenedField[], sciezka: string): FlattenedField | null {
  const [nazwa, ...reszta] = sciezka.split('.')
  const pole = pola.find((p) => p.name === nazwa)
  if (!pole) return null
  if (reszta.length === 0) return pole
  return 'flattenedFields' in pole ? znajdzPole(pole.flattenedFields, reszta.join('.')) : null
}

export async function pobierzWplatyDoWyjasnienia(
  payload: Payload,
  sciezka: string | null = WPLATA_DO_WYJASNIENIA.pole,
): Promise<WplataDoWyjasnienia[]> {
  if (!sciezka) return []
  const pole = znajdzPole(payload.collections.orders?.config.flattenedFields ?? [], sciezka)
  if (!pole) return []
  try {
    const wynik = await payload.find({
      collection: 'orders',
      where: {
        and: [
          // Do wyjaśnienia jest tylko wpłata za zamówienie, które nadal jest anulowane; po
          // przywróceniu do „Opłacone” sprawa jest zamknięta, nawet gdyby znacznik został.
          { status: { equals: 'anulowane' } },
          // Pole wyboru ma w bazie „nie” zamiast pustej wartości, więc pytamy o „tak”.
          { [sciezka]: pole.type === 'checkbox' ? { equals: true } : { exists: true } },
        ],
      },
      sort: '-updatedAt',
      depth: 0,
      limit: MAKS_WPLAT,
      overrideAccess: true,
    })
    return wynik.docs
      .map((zamowienie) => wplataZ(zamowienie, sciezka))
      .filter((wplata): wplata is WplataDoWyjasnienia => wplata !== null)
  } catch (blad) {
    payload.logger.warn({
      err: blad,
      msg: 'Pulpit: nie udało się odczytać płatności do wyjaśnienia.',
    })
    return []
  }
}
