/**
 * Cena wariantu = cena bazowa produktu + suma dopłat wybranych opcji (np. rozmiaru), w groszach.
 * Liczona na serwerze przy każdym zapisie wariantu (`ustawCeneWariantu`); pole ceny w panelu jest
 * tylko do odczytu. Po zmianie ceny produktu albo dopłaty opcji `przeliczWarianty` zapisuje ponownie
 * te warianty, których cena się już nie zgadza.
 *
 * Cena bazowa to cena opublikowana — tę płaci klient; szkic opublikowanego produktu nie zmienia cen
 * w sklepie aż do publikacji. Produkt nigdy nieopublikowany (klient go nie widzi) bierze cenę
 * z najnowszego szkicu, żeby sprzedawca widział w wariantach to, co właśnie wpisał.
 */
import type { CollectionBeforeChangeHook, PayloadRequest, Where } from 'payload'

type Id = number | string
type IdLubDokument = Id | { id: Id }

const idZ = (wartosc: IdLubDokument): Id => (typeof wartosc === 'object' ? wartosc.id : wartosc)

/** Pamięć podręczna na jedno przeliczenie: cena bazowa produktu i dopłaty opcji. */
type Pamiec = { bazowe: Map<string, number | null>; doplaty: Map<string, number> }

const nowaPamiec = (): Pamiec => ({ bazowe: new Map(), doplaty: new Map() })

async function cenaBazowa(req: PayloadRequest, produkt: Id, pamiec: Pamiec) {
  const klucz = String(produkt)
  if (pamiec.bazowe.has(klucz)) return pamiec.bazowe.get(klucz) ?? null
  const opcje = { collection: 'products', id: produkt, depth: 0, req } as const
  const glowny = await req.payload.findByID({
    ...opcje,
    select: { priceInPLN: true, _status: true },
  })
  // Tabela główna produktu zmienia się tylko przy publikacji; status „draft” w niej = nigdy
  // nieopublikowany (albo ukryty), więc bierzemy najnowszy szkic.
  const zrodlo =
    glowny?._status === 'draft'
      ? await req.payload.findByID({ ...opcje, draft: true, select: { priceInPLN: true } })
      : glowny
  const cena = typeof zrodlo?.priceInPLN === 'number' ? zrodlo.priceInPLN : null
  pamiec.bazowe.set(klucz, cena)
  return cena
}

async function sumaDoplat(req: PayloadRequest, opcje: IdLubDokument[], pamiec: Pamiec) {
  let suma = 0
  for (const opcja of opcje) {
    const klucz = String(idZ(opcja))
    if (!pamiec.doplaty.has(klucz)) {
      const dokument = await req.payload.findByID({
        collection: 'variantOptions',
        id: idZ(opcja),
        depth: 0,
        select: { doplataGrosze: true },
        req,
      })
      pamiec.doplaty.set(klucz, dokument?.doplataGrosze ?? 0)
    }
    suma += pamiec.doplaty.get(klucz) ?? 0
  }
  return suma
}

/** Cena wariantu w groszach albo `null`, gdy produkt nie ma ceny. */
async function cenaWariantu(
  req: PayloadRequest,
  produkt: IdLubDokument,
  opcje: IdLubDokument[],
  pamiec: Pamiec = nowaPamiec(),
): Promise<number | null> {
  const bazowa = await cenaBazowa(req, idZ(produkt), pamiec)
  if (bazowa === null) return null
  return bazowa + (await sumaDoplat(req, opcje, pamiec))
}

export const ustawCeneWariantu: CollectionBeforeChangeHook = async ({ data, originalDoc, req }) => {
  const produkt: IdLubDokument | undefined = data?.product ?? originalDoc?.product
  const opcje: IdLubDokument[] = data?.options ?? originalDoc?.options ?? []
  if (!produkt) return data
  const cena = await cenaWariantu(req, produkt, opcje)
  if (cena === null) {
    ostrzezBrakCeny(req, originalDoc?.id, produkt)
    return data
  }
  return { ...data, priceInPLNEnabled: true, priceInPLN: cena }
}

/**
 * Produkt bez ceny: wariant zostaje ze starą ceną (albo bez ceny). Nie po cichu — ostrzeżenie
 * z identyfikatorami, żeby sprzedawca/administrator wiedział, który produkt uzupełnić.
 */
function ostrzezBrakCeny(
  req: PayloadRequest,
  wariant: Id | undefined,
  produkt: IdLubDokument,
): void {
  req.payload.logger.warn({
    msg: `Wariant ${wariant == null ? '(nowy)' : String(wariant)}: produkt ${String(idZ(produkt))} nie ma ceny — ceny wariantu nie przeliczono (zostaje poprzednia).`,
  })
}

/**
 * Zapisuje ponownie warianty spełniające `gdzie`, których cena w tabeli głównej (ta, którą płaci
 * klient) różni się od wyliczonej. Zapis zachowuje status wariantu z tabeli głównej, żeby
 * przeliczenie nie ukryło opublikowanego wariantu. Zwraca liczbę przeliczonych wariantów.
 */
export async function przeliczWarianty(req: PayloadRequest, gdzie: Where): Promise<number> {
  const { docs } = await req.payload.find({
    collection: 'variants',
    where: gdzie,
    depth: 0,
    limit: 0,
    pagination: false,
    select: { product: true, options: true, priceInPLN: true, _status: true },
    req,
  })
  const pamiec = nowaPamiec()
  let przeliczone = 0
  for (const wariant of docs) {
    if (!wariant.product) continue
    const cena = await cenaWariantu(req, wariant.product, wariant.options ?? [], pamiec)
    if (cena === null) {
      ostrzezBrakCeny(req, wariant.id, wariant.product)
      continue
    }
    if (cena === wariant.priceInPLN) continue
    await req.payload.update({
      collection: 'variants',
      id: wariant.id,
      data: { _status: wariant._status ?? 'published' },
      depth: 0,
      req,
    })
    przeliczone++
  }
  return przeliczone
}
