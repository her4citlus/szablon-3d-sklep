/**
 * Porządki po starszych seedach: `corepack pnpm seed porzadki` pokazuje, co by usunął, a
 * `corepack pnpm seed porzadki usun` usuwa. Usuwa wyłącznie pokazowe pliki z szablonu (nazwy
 * z `assets/` razem z kopiami `-3`, `-7`, które Payload dopisywał przy powtórnym wgraniu),
 * na które nie wskazuje żaden dokument ani ustawienie sklepu — także szkic i starsza wersja.
 * Pliki wgrane przez sprzedawcę mają inne nazwy, więc nigdy nie trafiają na listę.
 */
import type { CollectionSlug, Field, Payload } from 'payload'

import type { DaneSklepu } from './dane'
import { KONTEKST, plikZdjeciaDodatkowego, plikZdjeciaKoloru } from './katalog'
import { rdzenPliku } from './nazwyPlikow'

type KolekcjaPlikow = 'media' | 'modele3d'
const KOLEKCJE_PLIKOW: readonly KolekcjaPlikow[] = ['media', 'modele3d']

export interface PlikDoUsuniecia {
  collection: KolekcjaPlikow
  id: number
  filename: string
}

type Odwolania = Record<KolekcjaPlikow, Set<number>>

/** Rdzenie nazw plików pokazowych z danych seeda, osobno dla zdjęć i modeli 3D. */
export function rdzeniePokazowe(dane: DaneSklepu): Record<KolekcjaPlikow, Set<string>> {
  const media = new Set<string>()
  const modele3d = new Set<string>()
  for (const p of dane.produkty) {
    for (const kolor of p.kolory) media.add(rdzenPliku(plikZdjeciaKoloru(p.slug, kolor)))
    media.add(rdzenPliku(plikZdjeciaDodatkowego(p.slug)))
    modele3d.add(rdzenPliku(`${p.slug}.glb`))
  }
  return { media, modele3d }
}

const czyKolekcjaPlikow = (c: unknown): c is KolekcjaPlikow =>
  typeof c === 'string' && (KOLEKCJE_PLIKOW as readonly string[]).includes(c)

function idZWartosci(wartosc: unknown): number | null {
  if (typeof wartosc === 'number') return wartosc
  if (typeof wartosc === 'object' && wartosc !== null && 'id' in wartosc) {
    const id = (wartosc as { id: unknown }).id
    return typeof id === 'number' ? id : null
  }
  return null
}

/** Odwołanie z pola upload/relacji: pojedyncze albo `hasMany`, zwykłe albo polimorficzne. */
function dodajZPola(pole: Field, wartosc: unknown, wynik: Odwolania): void {
  if (pole.type !== 'upload' && pole.type !== 'relationship') return
  const cele = Array.isArray(pole.relationTo) ? pole.relationTo : [pole.relationTo]
  for (const element of Array.isArray(wartosc) ? wartosc : [wartosc]) {
    if (typeof element === 'object' && element !== null && 'relationTo' in element) {
      const { relationTo, value } = element as { relationTo: unknown; value: unknown }
      const id = idZWartosci(value)
      if (czyKolekcjaPlikow(relationTo) && id !== null) wynik[relationTo].add(id)
      continue
    }
    const id = idZWartosci(element)
    const cel = cele.find(czyKolekcjaPlikow)
    if (cel && cele.length === 1 && id !== null) wynik[cel].add(id)
  }
}

/** Zdjęcia wstawione w tekst sformatowany (węzły `upload` edytora). */
function dodajZTekstu(wezel: unknown, wynik: Odwolania): void {
  if (Array.isArray(wezel)) {
    for (const w of wezel) dodajZTekstu(w, wynik)
    return
  }
  if (typeof wezel !== 'object' || wezel === null) return
  const obiekt = wezel as Record<string, unknown>
  const id = idZWartosci(obiekt.value)
  if (obiekt.type === 'upload' && czyKolekcjaPlikow(obiekt.relationTo) && id !== null) {
    wynik[obiekt.relationTo].add(id)
  }
  for (const w of Object.values(obiekt)) dodajZTekstu(w, wynik)
}

/** Przechodzi pola konfiguracji i dane dokumentu, zbierając odwołania do zdjęć i modeli. */
export function zbierzOdwolania(pola: readonly Field[], dane: unknown, wynik: Odwolania): void {
  if (typeof dane !== 'object' || dane === null) return
  const rekord = dane as Record<string, unknown>
  for (const pole of pola) {
    if (pole.type === 'tabs') {
      for (const zakladka of pole.tabs) {
        const wnetrze = 'name' in zakladka && zakladka.name ? rekord[zakladka.name] : rekord
        zbierzOdwolania(zakladka.fields, wnetrze, wynik)
      }
      continue
    }
    if (!('name' in pole) || !pole.name) {
      if ('fields' in pole) zbierzOdwolania(pole.fields, rekord, wynik)
      continue
    }
    const wartosc = rekord[pole.name]
    if (pole.type === 'richText') dodajZTekstu(wartosc, wynik)
    else if (pole.type === 'group') zbierzOdwolania(pole.fields, wartosc, wynik)
    else if (pole.type === 'array' && Array.isArray(wartosc)) {
      for (const wiersz of wartosc) zbierzOdwolania(pole.fields, wiersz, wynik)
    } else if (pole.type === 'blocks' && Array.isArray(wartosc)) {
      for (const blok of wartosc as { blockType?: string }[]) {
        const definicja = pole.blocks.find((b) => b.slug === blok.blockType)
        if (definicja) zbierzOdwolania(definicja.fields, blok, wynik)
      }
    } else dodajZPola(pole, wartosc, wynik)
  }
}

/**
 * Czy pola mogą wskazywać na zdjęcie albo model 3D: upload lub relacja do `media`/`modele3d`
 * albo tekst sformatowany (zdjęcie wstawione w tekst), także głęboko w grupach i tablicach.
 */
export function polaWskazujaNaPliki(pola: readonly Field[]): boolean {
  return pola.some((pole) => {
    if (pole.type === 'richText') return true
    if (pole.type === 'upload' || pole.type === 'relationship') {
      const cele = Array.isArray(pole.relationTo) ? pole.relationTo : [pole.relationTo]
      return cele.some(czyKolekcjaPlikow)
    }
    if (pole.type === 'tabs') return pole.tabs.some((z) => polaWskazujaNaPliki(z.fields))
    if (pole.type === 'blocks') {
      return pole.blocks.some((b) => typeof b === 'object' && polaWskazujaNaPliki(b.fields))
    }
    return 'fields' in pole && polaWskazujaNaPliki(pole.fields)
  })
}

/**
 * Odwołania ze wszystkich kolekcji, których pola mogą wskazywać na pliki (z każdą zapisaną
 * wersją, nie tylko bieżącą: przywrócona wersja nie może wskazać skasowanego pliku), i ze
 * wszystkich ustawień. Lista kolekcji pochodzi z konfiguracji, więc nowa kolekcja ze zdjęciem
 * jest chroniona bez zmian w tym pliku.
 */
async function odwolaniaSklepu(payload: Payload): Promise<Odwolania> {
  const wynik: Odwolania = { media: new Set(), modele3d: new Set() }
  for (const kolekcja of payload.config.collections) {
    if (!polaWskazujaNaPliki(kolekcja.fields)) continue
    const slug = kolekcja.slug as CollectionSlug
    const { docs } = await payload.find({
      collection: slug,
      pagination: false,
      depth: 0,
      draft: false,
      overrideAccess: true,
      context: KONTEKST,
    })
    for (const doc of docs) zbierzOdwolania(kolekcja.fields, doc, wynik)
    if (!kolekcja.versions) continue
    const wersje = await payload.findVersions({
      collection: slug,
      pagination: false,
      depth: 0,
      overrideAccess: true,
    })
    for (const wersja of wersje.docs) zbierzOdwolania(kolekcja.fields, wersja.version, wynik)
  }
  for (const global of payload.config.globals) {
    const dane = await payload.findGlobal({ slug: global.slug, depth: 0, overrideAccess: true })
    zbierzOdwolania(global.fields, dane, wynik)
  }
  return wynik
}

/** Pokazowe pliki bez żadnego odwołania — kandydaci do usunięcia (nic nie zmienia w bazie). */
export async function plikiDoUsuniecia(
  payload: Payload,
  dane: DaneSklepu,
): Promise<PlikDoUsuniecia[]> {
  const rdzenie = rdzeniePokazowe(dane)
  const odwolania = await odwolaniaSklepu(payload)
  const lista: PlikDoUsuniecia[] = []
  for (const collection of KOLEKCJE_PLIKOW) {
    const { docs } = await payload.find({
      collection,
      pagination: false,
      depth: 0,
      sort: 'filename',
      overrideAccess: true,
      context: KONTEKST,
    })
    for (const doc of docs) {
      if (!doc.filename || !rdzenie[collection].has(rdzenPliku(doc.filename))) continue
      if (odwolania[collection].has(doc.id)) continue
      lista.push({ collection, id: doc.id, filename: doc.filename })
    }
  }
  return lista
}

/** Tryb porządków seeda: wypisuje listę; z `usun` kasuje rekordy razem z plikami na dysku. */
export async function porzadki(payload: Payload, dane: DaneSklepu, usun: boolean): Promise<void> {
  const lista = await plikiDoUsuniecia(payload, dane)
  if (lista.length === 0) {
    payload.logger.info('Porządki: nie ma nieużywanych pokazowych plików. Nic do usunięcia.')
    return
  }
  const opis = lista.map(
    (p) => `  ${p.collection === 'media' ? 'zdjęcie' : 'model 3D'}: ${p.filename}`,
  )
  if (!usun) {
    payload.logger.info(
      [
        `Porządki (podgląd, nic nie zmieniam): ${lista.length} nieużywanych pokazowych plików:`,
        ...opis,
        'Żeby je usunąć: corepack pnpm seed porzadki usun',
      ].join('\n'),
    )
    return
  }
  // Błąd przy jednym pliku nie przerywa reszty; na końcu log mówi, co zniknęło, a co zostało.
  const usuniete: string[] = []
  const nieudane: string[] = []
  for (const [i, plik] of lista.entries()) {
    try {
      await payload.delete({
        collection: plik.collection,
        id: plik.id,
        overrideAccess: true,
        context: KONTEKST,
      })
      usuniete.push(opis[i])
    } catch (blad) {
      nieudane.push(`${opis[i]} (${blad instanceof Error ? blad.message : String(blad)})`)
    }
  }
  payload.logger.info([`Porządki: usunięto ${usuniete.length} plików:`, ...usuniete].join('\n'))
  if (nieudane.length > 0) {
    throw new Error(
      [`Porządki: nie udało się usunąć ${nieudane.length} plików:`, ...nieudane].join('\n'),
    )
  }
}
