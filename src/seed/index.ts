/**
 * Zasilenie bazy danymi pokazowymi z dane/sklep.json i plikami z assets/.
 * Uruchomienie: `pnpm seed`. Można uruchamiać wielokrotnie — nic się nie dubluje.
 */
import config from '@payload-config'
import { getPayload, type Payload } from 'payload'

import { wymagajAktualnejBazy } from '@/lib/baza/migracje'

import { type DaneSklepu, wczytajDane } from './dane'
import { KONTEKST, type Slowniki, zasilKategorie, zasilOpcjeKolorow, zasilProdukt } from './katalog'
import { porzadki } from './porzadki'

/**
 * `corepack pnpm seed` — dane pokazowe; `seed porzadki` — podgląd nieużywanych pokazowych plików;
 * `seed porzadki usun` — usunięcie ich (`src/seed/porzadki.ts`). `payload run` przekazuje skryptowi
 * tylko słowa bez myślników, stąd polecenia słowami.
 */
const [POLECENIE, TRYB] = process.argv.slice(2)

async function zasilAdministratora(payload: Payload): Promise<void> {
  // Kreator `pnpm pierwszy-start` zakłada konto osobno (`pnpm admin:utworz`) i wgrywa tylko dane.
  if (process.env.SEED_BEZ_ADMINISTRATORA === '1') return
  const email = process.env.SEED_ADMIN_EMAIL?.trim()
  const haslo = process.env.SEED_ADMIN_PASSWORD
  if (!email || !haslo) {
    payload.logger.warn(
      'Brak SEED_ADMIN_EMAIL lub SEED_ADMIN_PASSWORD w .env — pomijam konto administratora.',
    )
    return
  }
  const istniejacy = await payload.find({
    collection: 'users',
    where: { email: { equals: email } },
    limit: 1,
    depth: 0,
  })
  const uzytkownik = istniejacy.docs[0]
  if (!uzytkownik) {
    await payload.create({
      collection: 'users',
      data: { email, password: haslo, name: 'Administrator', roles: ['admin'] },
    })
    payload.logger.info(`Utworzono konto administratora ${email}.`)
    return
  }
  // Istniejącemu kontu nie zmieniamy hasła; pilnujemy tylko roli administratora.
  if (!uzytkownik.roles?.includes('admin')) {
    await payload.update({
      collection: 'users',
      id: uzytkownik.id,
      data: { roles: [...(uzytkownik.roles ?? []), 'admin'] },
    })
  }
  payload.logger.info(`Konto administratora ${email} już istnieje.`)
}

/**
 * Dane sprzedawcy, czas odpowiedzi i zasady zwrotów z pliku trafiają do bazy tylko wtedy, gdy pola
 * są jeszcze puste — ponowny seed nie nadpisze danych, które sprzedawca wpisał już w panelu.
 * NIP zostaje pusty, a do danych pokazowych nie trafia żaden numer rachunku.
 */
async function polaDoUzupelnienia(payload: Payload, dane: DaneSklepu) {
  const s = dane.sklep
  const obecne = await payload.findGlobal({
    slug: 'ustawienia-sklepu',
    depth: 0,
    overrideAccess: true,
  })
  const pusty = (w: string | null | undefined) => !w?.trim()
  const sprzedawcaPusty = [
    obecne.sprzedawca?.nazwa,
    obecne.sprzedawca?.ulica,
    obecne.sprzedawca?.kodPocztowy,
    obecne.sprzedawca?.miasto,
  ].every(pusty)
  return {
    ...(s.czasOdpowiedzi && pusty(obecne.czasOdpowiedzi)
      ? { czasOdpowiedzi: s.czasOdpowiedzi }
      : {}),
    ...(s.sprzedawca && sprzedawcaPusty
      ? { sprzedawca: { ...s.sprzedawca, nip: obecne.sprzedawca?.nip ?? null } }
      : {}),
    ...(s.zwroty && pusty(obecne.zwroty?.adres) && !obecne.zwroty?.obowiazujeOd
      ? {
          zwroty: {
            dniNaOdstapienie: obecne.zwroty?.dniNaOdstapienie ?? s.zwroty.dniNaOdstapienie,
            kosztOdeslania: obecne.zwroty?.kosztOdeslania ?? s.zwroty.kosztOdeslania,
            adres: s.zwroty.adres || null,
          },
        }
      : {}),
  }
}

async function zasilUstawienia(payload: Payload, dane: DaneSklepu): Promise<void> {
  const s = dane.sklep
  const uzupelnienia = await polaDoUzupelnienia(payload, dane)
  await payload.updateGlobal({
    slug: 'ustawienia-sklepu',
    data: {
      nazwa: s.nazwa,
      podpis: s.podpis,
      opis: s.opis,
      motyw: s.motyw,
      akcent: s.akcent as never,
      email: s.email || null,
      discord: s.discord || null,
      instagram: s.instagram || null,
      czasRealizacji: { odDni: s.czasRealizacjiDni[0], doDni: s.czasRealizacjiDni[1] },
      darmowaDostawaOdGroszy: dane.darmowaDostawaOdGroszy,
      ...uzupelnienia,
    },
    context: KONTEKST,
  })
}

async function zasilDostawy(payload: Payload, dane: DaneSklepu): Promise<void> {
  for (const [i, d] of dane.dostawy.entries()) {
    const data = {
      klucz: d.id,
      nazwa: d.nazwa,
      cenaGrosze: d.cenaGrosze,
      czas: d.czas,
      miejsce: d.miejsce || null,
      wymagaPunktu: d.wymagaPunktu,
      kolejnosc: i + 1,
    }
    const { docs } = await payload.find({
      collection: 'dostawy',
      where: { klucz: { equals: d.id } },
      limit: 1,
    })
    if (docs[0])
      await payload.update({ collection: 'dostawy', id: docs[0].id, data, context: KONTEKST })
    else await payload.create({ collection: 'dostawy', data, context: KONTEKST })
  }
}

async function zasilPytania(payload: Payload, dane: DaneSklepu): Promise<void> {
  for (const [i, p] of dane.pytania.entries()) {
    const data = { pytanie: p.pytanie, odpowiedz: p.odpowiedz, kolejnosc: i + 1 }
    const { docs } = await payload.find({
      collection: 'pytania',
      where: { pytanie: { equals: p.pytanie } },
      limit: 1,
    })
    if (docs[0])
      await payload.update({ collection: 'pytania', id: docs[0].id, data, context: KONTEKST })
    else await payload.create({ collection: 'pytania', data, context: KONTEKST })
  }
}

async function policz(payload: Payload): Promise<Record<string, number>> {
  const kolekcje = [
    'products',
    'variants',
    'categories',
    'variantOptions',
    'dostawy',
    'pytania',
    'media',
    'modele3d',
  ] as const
  const wynik: Record<string, number> = {}
  for (const c of kolekcje) wynik[c] = (await payload.count({ collection: c })).totalDocs
  wynik.filamenty = (
    await payload.count({ collection: 'variantOptions', where: { hex: { exists: true } } })
  ).totalDocs
  return wynik
}

async function main(): Promise<void> {
  const payload = await getPayload({ config })
  // Schemat tworzy i zmienia tylko `pnpm aktualizuj`; na pustej bazie seed nie ma gdzie pisać.
  await wymagajAktualnejBazy(payload)
  const dane = await wczytajDane()
  if (POLECENIE === 'porzadki') {
    if (TRYB !== undefined && TRYB !== 'usun') {
      throw new Error(`Nieznany tryb „${TRYB}”. Użyj: seed porzadki albo seed porzadki usun.`)
    }
    await porzadki(payload, dane, TRYB === 'usun')
    return
  }
  if (POLECENIE !== undefined) {
    throw new Error(`Nieznane polecenie „${POLECENIE}”. Użyj: seed albo seed porzadki.`)
  }
  payload.logger.info(`Seed sklepu (Node ${process.version}).`)

  await zasilAdministratora(payload)
  await zasilUstawienia(payload, dane)
  const kategorie = await zasilKategorie(payload, dane)
  const { typy, kolory } = await zasilOpcjeKolorow(payload, dane)
  const nazwyKolorow = new Map(dane.filamenty.map((f) => [f.id, f.nazwa]))
  const slowniki: Slowniki = { kategorie, typy, kolory, nazwyKolorow }

  for (const p of dane.produkty) {
    const wynik = await zasilProdukt(payload, p, slowniki)
    payload.logger.info(
      `Produkt ${p.slug}: ${wynik.warianty} wariantów, ${wynik.zdjecia} zdjęć, model 3D: ${wynik.model ? 'tak' : 'nie'}.`,
    )
  }
  await zasilDostawy(payload, dane)
  await zasilPytania(payload, dane)

  payload.logger.info(`Stan bazy: ${JSON.stringify(await policz(payload))}`)
}

try {
  await main()
  process.exit(0)
} catch (blad) {
  console.error('Seed nie powiódł się:', blad)
  process.exit(1)
}
