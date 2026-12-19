/**
 * Dane formularza „Druk z Twojego pliku”: czy sklep przyjmuje zapytania (Ustawienia sklepu →
 * Druk z pliku oraz Treści sklepu) i lista kolorów filamentu z materiałem. Wersje bez cache dla endpointu, z cache
 * (znacznik sklepu, czyszczony po każdej zmianie w panelu) dla stron witryny.
 */
import configPromise from '@payload-config'
import { unstable_cache } from 'next/cache'
import { getPayload, type Payload } from 'payload'

import { ZNACZNIK_SKLEPU } from '@/lib/sklep/odswiezanie'
import { TYP_WARIANTU_KOLOR } from '@/lib/sklep/stale'

export interface KolorDoWyboru {
  id: string
  nazwa: string
}

export interface DaneDrukuZPliku {
  przyjmuje: boolean
  kolory: KolorDoWyboru[]
}

/**
 * Formularz przyjmuje zapytania tylko przy OBU przełącznikach: „Druk z pliku → Przyjmuję zapytania”
 * i „Treści sklepu → Przyjmuję druk z pliku klienta”. Samo pierwsze przy wyłączonym drugim zostawiało
 * działający formularz, choć menu, strona główna i regulamin mówią, że sklep druku z pliku nie robi.
 * Puste drugie pole (dokument sprzed jego dodania) liczy się jak domyślne „włączone”.
 */
export async function zapytajCzyPrzyjmuje(payload: Payload): Promise<boolean> {
  const ustawienia = await payload.findGlobal({
    slug: 'ustawienia-sklepu',
    depth: 0,
    overrideAccess: true,
  })
  return ustawienia.drukZPliku?.przyjmuje === true && ustawienia.tresci?.drukZPliku !== false
}

/** Dostępne kolory filamentu (bez „chwilowo brak”) jako „PLA mat — Grafit”, w kolejności nazw. */
export async function zapytajKolory(payload: Payload): Promise<KolorDoWyboru[]> {
  const typy = await payload.find({
    collection: 'variantTypes',
    where: { name: { equals: TYP_WARIANTU_KOLOR } },
    depth: 0,
    limit: 1,
    overrideAccess: false,
  })
  const typ = typy.docs[0]
  if (!typ) return []
  const opcje = await payload.find({
    collection: 'variantOptions',
    where: { and: [{ variantType: { equals: typ.id } }, { chwilowoBrak: { not_equals: true } }] },
    depth: 0,
    limit: 0,
    pagination: false,
    sort: ['material', 'label'],
    overrideAccess: false,
  })
  return opcje.docs.map((o) => ({
    id: String(o.id),
    nazwa: o.material?.trim() ? `${o.material.trim()} — ${o.label}` : o.label,
  }))
}

const payloadSklepu = () => getPayload({ config: configPromise })

const daneZCache = unstable_cache(
  async (): Promise<DaneDrukuZPliku> => {
    const payload = await payloadSklepu()
    const [przyjmuje, kolory] = await Promise.all([
      zapytajCzyPrzyjmuje(payload),
      zapytajKolory(payload),
    ])
    return { przyjmuje, kolory }
  },
  ['sklep', 'druk-z-pliku', '1'],
  { tags: [ZNACZNIK_SKLEPU] },
)

/** Ustawienie i kolory dla stron witryny (z cache). */
export function pobierzDaneDrukuZPliku(): Promise<DaneDrukuZPliku> {
  return daneZCache()
}
