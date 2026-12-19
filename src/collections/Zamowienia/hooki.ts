/**
 * Hooki kolekcji zamówień:
 * - numer zamówienia nadawany na serwerze przy tworzeniu (`W-2026-0001`);
 * - status przy tworzeniu zawsze „oczekuje na płatność”;
 * - zmiana statusu tylko przez administratora i tylko po dozwolonych przejściach;
 *   ręczne „Opłacone” zapisuje, kto i kiedy potwierdził;
 * - każda zmiana statusu dopisuje wpis do historii (kto, kiedy, z czego na co);
 * - po opłaceniu: transakcja „succeeded” i e-mail do klienta; po wysłaniu i anulowaniu: e-mail.
 *
 * Webhook dostawcy NIE przechodzi przez te hooki ze zmianą statusu — robi atomową aktualizację
 * w `src/platnosci/przejscieStanu.ts`, a potem dopisuje szczegóły z flagą kontekstu poniżej.
 * Przyciski panelu i porządki robią to samo. Pole `status` ma `access.update = false`, więc REST
 * nie zmienia już stanu; gałąź „administrator przez zapis” zostaje jako pas bezpieczeństwa dla
 * kodu serwera z `overrideAccess: true`.
 */
import { APIError, ValidationError } from 'payload'
import type { CollectionAfterChangeHook, CollectionBeforeChangeHook, PayloadRequest } from 'payload'

import { checkRole } from '@/access/utilities'
import { poOplaceniu } from '@/lib/zamowienie/poOplaceniu'
import { skutkiZmianyStanu } from '@/lib/zamowienie/poZmianieStanu'
import {
  ETYKIETY_STATUSU,
  STATUS_POCZATKOWY,
  czyStatusZamowienia,
  dozwolonePrzejscia,
} from '@/lib/zamowienie/statusy'
import type { User } from '@/payload-types'
import {
  KONTEKST_WPIS_HISTORII,
  KONTEKST_ZMIANA_SYSTEMOWA,
  czyWpisHistorii,
  zDopisanym,
} from './historia'

export { KONTEKST_ZMIANA_SYSTEMOWA } from './historia'

const WZOR_NUMERU = /^W-(\d{4})-(\d{4,})$/

/** Rok kalendarzowy w Polsce — nie w strefie serwera (zamówienie z sylwestra po 23:00 UTC to już nowy rok). */
const ROK_W_POLSCE = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Warsaw',
  year: 'numeric',
})

export async function nastepnyNumerZamowienia(
  req: PayloadRequest,
  data = new Date(),
): Promise<string> {
  const rok = Number(ROK_W_POLSCE.format(data))
  const prefiks = `W-${rok}-`
  const ostatnie = await req.payload.find({
    collection: 'orders',
    // Dopasowanie początku: `like` szuka „zawiera” (każde słowo osobno). Zakres tekstowy
    // [„W-2026-”, „W-2026.”) to dokładnie numery zaczynające się od prefiksu („.” jest po „-” w ASCII).
    where: {
      and: [{ numer: { greater_than_equal: prefiks } }, { numer: { less_than: `W-${rok}.` } }],
    },
    sort: '-createdAt',
    limit: 20,
    depth: 0,
    overrideAccess: true,
    pagination: false,
    select: { numer: true },
    req,
  })
  let najwyzszy = 0
  for (const dok of ostatnie.docs) {
    const dopasowanie = WZOR_NUMERU.exec(dok.numer ?? '')
    if (dopasowanie && Number(dopasowanie[1]) === rok) {
      najwyzszy = Math.max(najwyzszy, Number(dopasowanie[2]))
    }
  }
  return `${prefiks}${String(najwyzszy + 1).padStart(4, '0')}`
}

const etykieta = (s: unknown): string =>
  czyStatusZamowienia(s) ? ETYKIETY_STATUSU[s] : String(s ?? 'brak')

export const kontrolaStatusu: CollectionBeforeChangeHook = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (operation === 'create') {
    return {
      ...data,
      status: STATUS_POCZATKOWY,
      numer: await nastepnyNumerZamowienia(req),
    }
  }

  const poprzedni = originalDoc?.status
  const nowy = data.status ?? poprzedni
  // Numer nie zmienia się po nadaniu (także przez API administratora).
  const bezZmianyNumeru = { ...data, numer: originalDoc?.numer ?? data.numer }
  const systemowa = req.context?.[KONTEKST_ZMIANA_SYSTEMOWA] === true
  if (nowy === poprzedni) {
    // Przejście zrobione warunkowym UPDATE poza hookami: wpis historii przychodzi w kontekście.
    const wpis = systemowa ? req.context?.[KONTEKST_WPIS_HISTORII] : undefined
    return czyWpisHistorii(wpis)
      ? { ...bezZmianyNumeru, historia: zDopisanym(originalDoc?.historia, wpis) }
      : bezZmianyNumeru
  }
  if (systemowa) {
    return czyStatusZamowienia(nowy)
      ? {
          ...bezZmianyNumeru,
          historia: zDopisanym(originalDoc?.historia, {
            z: czyStatusZamowienia(poprzedni) ? poprzedni : null,
            na: nowy,
            kto: 'sklep',
            zrodlo: 'system',
          }),
        }
      : bezZmianyNumeru
  }

  const uzytkownik = req.user as User | null | undefined
  if (!uzytkownik || !checkRole(['admin'], uzytkownik)) {
    throw new APIError('Tylko administrator może zmienić status zamówienia.', 403, undefined, true)
  }
  if (
    !czyStatusZamowienia(poprzedni) ||
    !czyStatusZamowienia(nowy) ||
    !dozwolonePrzejscia({ ...originalDoc, status: poprzedni }).includes(nowy)
  ) {
    throw new ValidationError({
      collection: 'orders',
      errors: [
        {
          path: 'status',
          message: `Nie można zmienić statusu z „${etykieta(poprzedni)}” na „${etykieta(nowy)}”.`,
        },
      ],
      req,
    })
  }

  const zHistoria = {
    ...bezZmianyNumeru,
    historia: zDopisanym(originalDoc?.historia, {
      z: poprzedni,
      na: nowy,
      kto: uzytkownik.email,
      zrodlo: 'panel',
    }),
  }
  if (nowy === 'wyslane') {
    return {
      ...zHistoria,
      przesylka: {
        ...(originalDoc?.przesylka ?? {}),
        ...(data.przesylka ?? {}),
        wyslanoO: originalDoc?.przesylka?.wyslanoO ?? new Date().toISOString(),
      },
    }
  }
  if (nowy === 'oplacone') {
    return {
      ...zHistoria,
      platnosc: {
        ...(originalDoc?.platnosc ?? {}),
        ...(data.platnosc ?? {}),
        potwierdzonoO: new Date().toISOString(),
        potwierdzil: uzytkownik.id,
        sposobPotwierdzenia: 'recznie',
      },
    }
  }
  return zHistoria
}

export const poZmianieStatusu: CollectionAfterChangeHook = async ({
  doc,
  operation,
  previousDoc,
  req,
}) => {
  if (operation !== 'update') return doc
  if (req.context?.[KONTEKST_ZMIANA_SYSTEMOWA] === true) return doc
  const z = previousDoc?.status
  const na = doc.status
  if (z === na || !czyStatusZamowienia(z) || !czyStatusZamowienia(na)) return doc
  if (na === 'oplacone') {
    await poOplaceniu(req.payload, doc.id, { req, zAnulowanego: z === 'anulowane' })
    return doc
  }
  // Wysłane i anulowane: e-mail do klienta, zamknięcie transakcji, zwolnienie koszyka.
  await skutkiZmianyStanu(req.payload, doc, z, na)
  return doc
}
