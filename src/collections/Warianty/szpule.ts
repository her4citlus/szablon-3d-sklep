/**
 * Stan szpul przy kolorze filamentu (kolekcja `variantOptions`, „Filamenty i rozmiary”).
 * Osobny plik, żeby `./index.ts` zmienił się tylko w dwóch liniach (lista pól i hook).
 *
 * Pola widzi i zmienia wyłącznie administrator: nie trafiają do publicznego API ani do danych
 * witryny (klient widzi tylko „chwilowo brak”). Wszystkie są opcjonalne — puste „Zostało na
 * szpulach” znaczy, że sklep niczego nie liczy i działa jak dotąd.
 */
import type { CollectionBeforeChangeHook, Field, FieldAccess, PayloadRequest } from 'payload'

import { adminOnlyFieldAccess } from '@/access/adminOnlyFieldAccess'
import { PROG_DOMYSLNY_G, czyLiczony, znacznikBraku, type StanSzpuli } from '@/lib/szpule/logika'

/** Flaga kontekstu: zapis stanu przez sklep (odejmowanie), nie ręczna decyzja sprzedawcy. */
export const KONTEKST_SZPULE = 'szpuleZapisSklepu'

const nigdy: FieldAccess = () => false
const tylkoAdministrator = {
  create: adminOnlyFieldAccess,
  read: adminOnlyFieldAccess,
  update: adminOnlyFieldAccess,
}
/** Tylko dla koloru filamentu (ma hex albo nie ma dopłaty) — rozmiar nie ma szpul. */
const tylkoKolor = (dane: Record<string, unknown> | undefined): boolean =>
  Boolean(dane?.hex) || !dane?.doplataGrosze

export const polaSzpul: Field[] = [
  {
    type: 'collapsible',
    label: 'Stan szpul (opcjonalnie)',
    admin: {
      initCollapsed: false,
      condition: tylkoKolor,
      description:
        'Jeśli chcesz, sklep policzy filament za Ciebie. Gdy oznaczysz zamówienie „W druku”, odejmie wagę wydruków od stanu tego koloru. Kto nie chce liczyć, zostawia puste pola — nic się wtedy nie zmienia.',
    },
    fields: [
      {
        type: 'row',
        fields: [
          {
            name: 'zostaloG',
            label: 'Zostało na szpulach (g)',
            type: 'number',
            min: 0,
            access: tylkoAdministrator,
            admin: {
              description:
                'Ile gramów tego koloru masz teraz na wszystkich szpulach razem. Po kupnie nowej szpuli dopisz jej wagę (np. +1000).',
            },
          },
          {
            name: 'ostrzegajPonizejG',
            label: 'Ostrzegaj poniżej (g)',
            type: 'number',
            min: 0,
            defaultValue: PROG_DOMYSLNY_G,
            access: tylkoAdministrator,
            admin: {
              description: `Poniżej tej ilości pulpit pokaże kolor jako kończący się. Domyślnie ${PROG_DOMYSLNY_G} g.`,
            },
          },
        ],
      },
      {
        name: 'samOznaczBrak',
        label: 'Sam oznacz kolor jako chwilowo niedostępny, gdy zabraknie',
        type: 'checkbox',
        defaultValue: false,
        access: tylkoAdministrator,
        admin: {
          description:
            'Gdy filamentu zostanie 0 g albo mniej niż na najmniejszą rzecz w tym kolorze, sklep sam zaznaczy „chwilowo brak”. Po uzupełnieniu stanu powyżej progu ostrzegania sam to odznaczy — ale tylko wtedy, gdy zaznaczył sam. Twojego ręcznego zaznaczenia nie rusza.',
        },
      },
      {
        name: 'brakAutomatyczny',
        label: '„Chwilowo brak” zaznaczył sklep',
        type: 'checkbox',
        defaultValue: false,
        access: { create: nigdy, read: adminOnlyFieldAccess, update: nigdy },
        admin: {
          readOnly: true,
          condition: (dane) => Boolean(dane?.brakAutomatyczny),
          description:
            'Sklep oznaczył ten kolor sam, bo skończył się filament. Zniknie po uzupełnieniu stanu.',
        },
      },
    ],
  },
]

/** Najmniejsza waga produktu (g), który ma wariant w tym kolorze; null, gdy żaden nie ma wagi. */
async function najmniejszaRzecz(req: PayloadRequest, kolorId: number): Promise<number | null> {
  const warianty = await req.payload.find({
    collection: 'variants',
    where: { options: { in: [kolorId] } },
    depth: 0,
    limit: 0,
    pagination: false,
    overrideAccess: true,
    select: { product: true },
    req,
  })
  const produkty = [
    ...new Set(
      warianty.docs
        .map((w) => (typeof w.product === 'object' ? w.product?.id : w.product))
        .filter((id): id is number => typeof id === 'number'),
    ),
  ]
  if (produkty.length === 0) return null
  const wynik = await req.payload.find({
    collection: 'products',
    where: { id: { in: produkty } },
    depth: 0,
    limit: 0,
    pagination: false,
    overrideAccess: true,
    select: { wagaG: true },
    req,
  })
  const wagi = wynik.docs
    .map((p) => p.wagaG)
    .filter((w): w is number => typeof w === 'number' && w > 0)
  return wagi.length > 0 ? Math.min(...wagi) : null
}

/**
 * Po każdej zmianie koloru (ręcznej albo przez odejmowanie) ustala znacznik „chwilowo brak”
 * według `znacznikBraku`. Ręczne zaznaczenie albo odznaczenie przez sprzedawcę wygrywa zawsze.
 */
export const znacznikPoZmianieStanu: CollectionBeforeChangeHook = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  const stan: StanSzpuli = { ...(originalDoc ?? {}), ...data }
  const odSklepu = req.context?.[KONTEKST_SZPULE] === true
  const recznaDecyzja =
    !odSklepu &&
    typeof data.chwilowoBrak === 'boolean' &&
    data.chwilowoBrak !== Boolean(operation === 'create' ? false : originalDoc?.chwilowoBrak)
  if (!recznaDecyzja && !czyLiczony(stan.zostaloG)) return data

  const kolorId = originalDoc?.id
  const potrzebna =
    czyLiczony(stan.zostaloG) && typeof kolorId === 'number'
      ? await najmniejszaRzecz(req, kolorId)
      : null
  return { ...data, ...znacznikBraku(stan, potrzebna, recznaDecyzja) }
}
