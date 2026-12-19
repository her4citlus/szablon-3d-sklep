// @vitest-environment node
/**
 * Konta i bezpieczeństwo panelu: rola administratora tylko z kodu serwera albo od administratora,
 * klient nie wchodzi do panelu, zamówień i transakcji nie da się usunąć, hasło z instalacji,
 * lista kontrolna bez sekretów. Do tego: kolor „chwilowo brak” i nowe pola ustawień.
 */
import { randomUUID } from 'crypto'
import type { FieldHook, Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { rolaTylkoOdAdministratora } from '@/collections/Users/hooks/rolaTylkoOdAdministratora'
import { zapytajProdukt, zapytajUstawienia } from '@/lib/sklep/zapytania'
import { czyHasloPasuje, czyHasloZInstalacji } from '@/panel/bezpieczenstwo/hasloInstalacyjne'
import { utworzAdministratora } from '@/panel/instalacja/administrator'
import { zbudujListeKontrolna } from '@/panel/pulpit/listaKontrolna'
import { rest, zalogujRest } from '../../helpers/rest'
import {
  administrator,
  daneZamowienia,
  koszykGoscia,
  payloadTestowy,
  zamowienieGoscia,
  zloz,
} from '../../helpers/zamowienia'

let payload: Payload

const losoweIp = (): string =>
  `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.11`
const nowyEmail = (przedrostek: string): string =>
  `${przedrostek}-${randomUUID().slice(0, 8)}@test.local`
const noweHaslo = (): string => `Haslo-${randomUUID()}`

async function rolePo(email: string): Promise<string[]> {
  const { docs } = await payload.find({
    collection: 'users',
    where: { email: { equals: email } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return docs[0]?.roles ?? []
}

beforeAll(async () => {
  payload = await payloadTestowy()
})

describe('rola administratora', () => {
  it('publiczna rejestracja z roles: ["admin"] tworzy zwykłego klienta', async () => {
    const email = nowyEmail('sprytny')
    const odp = await rest('POST', '/users', {
      body: { email, password: noweHaslo(), roles: ['admin'] },
      naglowki: { 'x-forwarded-for': losoweIp() },
    })
    expect(odp.status).toBe(201)
    expect(await rolePo(email)).toEqual(['customer'])
  })

  it('endpoint „pierwszy użytkownik” jest zamknięty i nie zakłada konta', async () => {
    const email = nowyEmail('pierwszy')
    const odp = await rest('POST', '/users/first-register', {
      body: { email, password: noweHaslo(), roles: ['admin'] },
      naglowki: { 'x-forwarded-for': losoweIp() },
    })
    expect(odp.status).toBe(403)
    expect(JSON.stringify(odp.json)).toContain('admin:utworz')
    expect(await rolePo(email)).toEqual([])
  })

  it('hook pola roles: żądanie REST bez administratora traci rolę admin (także na pustej bazie)', async () => {
    const ostrzezenia: unknown[] = []
    const req = {
      payload: {
        find: async () => ({ totalDocs: 0, docs: [] }),
        logger: { warn: (wpis: unknown) => ostrzezenia.push(wpis) },
      },
      payloadAPI: 'REST',
      user: undefined,
    }
    const hak = rolaTylkoOdAdministratora as FieldHook
    expect(await hak({ operation: 'create', req, value: ['admin'] } as never)).toEqual(['customer'])
    expect(await hak({ operation: 'create', req, value: ['admin', 'customer'] } as never)).toEqual([
      'customer',
    ])
    expect(await hak({ operation: 'create', req, value: ['customer'] } as never)).toEqual([
      'customer',
    ])
    expect(ostrzezenia).toHaveLength(2)

    const admin = await administrator(payload)
    const odAdmina = { ...req, user: { ...admin, collection: 'users' } }
    expect(await hak({ operation: 'update', req: odAdmina, value: ['admin'] } as never)).toEqual([
      'admin',
    ])
  })

  it('klient nie nada sobie roli administratora zapisem własnego konta', async () => {
    const email = nowyEmail('awans')
    const haslo = noweHaslo()
    const konto = await payload.create({
      collection: 'users',
      data: { email, password: haslo, roles: ['customer'] },
      overrideAccess: true,
    })
    const token = await zalogujRest(email, haslo, losoweIp())
    await rest('PATCH', `/users/${konto.id}`, { token, body: { roles: ['admin'] } })
    expect(await rolePo(email)).toEqual(['customer'])
  })

  it('polecenie instalacyjne: tworzy administratora, wymaga hasła co najmniej 12 znaków', async () => {
    const email = nowyEmail('instalacja')
    const zaKrotkie = await utworzAdministratora(payload, { email, haslo: 'krotkie-11z' })
    expect(zaKrotkie.ok).toBe(false)
    expect(await rolePo(email)).toEqual([])

    const haslo = noweHaslo()
    expect(await utworzAdministratora(payload, { email, haslo })).toEqual({
      ok: true,
      akcja: 'utworzono',
      email,
    })
    expect(await rolePo(email)).toEqual(['admin'])
    expect(await utworzAdministratora(payload, { email, haslo })).toMatchObject({
      akcja: 'bez-zmian',
    })
    // Konto działa: logowanie i dostęp do panelu.
    const token = await zalogujRest(email, haslo, losoweIp())
    const dostep = await rest('GET', '/access', { token })
    expect(dostep.json.canAccessAdmin).toBe(true)
  })

  it('istniejącemu klientowi polecenie nadaje rolę, ale nie zmienia hasła', async () => {
    const email = nowyEmail('awans-serwer')
    const stareHaslo = noweHaslo()
    await payload.create({
      collection: 'users',
      data: { email, password: stareHaslo, roles: ['customer'] },
      overrideAccess: true,
    })
    const wynik = await utworzAdministratora(payload, { email, haslo: noweHaslo() })
    expect(wynik).toMatchObject({ ok: true, akcja: 'nadano-role' })
    expect(await rolePo(email)).toEqual(['customer', 'admin'])
    await expect(zalogujRest(email, stareHaslo, losoweIp())).resolves.toEqual(expect.any(String))
  })
})

describe('dostęp do panelu i usuwanie', () => {
  it('klient z kontem nie ma dostępu do panelu (canAccessAdmin = false)', async () => {
    const email = nowyEmail('klient-panel')
    const haslo = noweHaslo()
    await payload.create({
      collection: 'users',
      data: { email, password: haslo, roles: ['customer'] },
      overrideAccess: true,
    })
    const token = await zalogujRest(email, haslo, losoweIp())
    const dostep = await rest('GET', '/access', { token })
    expect(dostep.status).toBe(200)
    // Payload pomija w odpowiedzi uprawnienia, których nie ma (brak klucza = brak dostępu).
    expect(dostep.json.canAccessAdmin).not.toBe(true)
    expect(dostep.json.canAccessAdmin ?? false).toBe(false)
    expect((await rest('GET', '/access')).json.canAccessAdmin ?? false).toBe(false)
  })

  it('administrator nie usunie zamówienia ani transakcji i nie utworzy ich przez REST', async () => {
    const email = nowyEmail('admin-usuwanie')
    const haslo = noweHaslo()
    await utworzAdministratora(payload, { email, haslo })
    const token = await zalogujRest(email, haslo, losoweIp())
    const z = await zamowienieGoscia(payload)
    const transakcje = await payload.find({
      collection: 'transactions',
      where: { order: { equals: z.id } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    const transakcja = transakcje.docs[0]
    expect(transakcja).toBeDefined()

    expect((await rest('DELETE', `/orders/${z.id}`, { token })).status).toBe(403)
    expect((await rest('DELETE', `/transactions/${transakcja!.id}`, { token })).status).toBe(403)
    expect(
      (await rest('PATCH', `/transactions/${transakcja!.id}`, { token, body: { amount: 1 } }))
        .status,
    ).toBe(403)
    expect((await rest('POST', '/orders', { token, body: { amount: 1 } })).status).toBe(403)
    expect((await rest('POST', '/transactions', { token, body: { amount: 1 } })).status).toBe(403)

    expect(
      await payload.findByID({ collection: 'orders', id: z.id, overrideAccess: true }),
    ).toMatchObject({ id: z.id })
    const poTransakcji = await payload.findByID({
      collection: 'transactions',
      id: transakcja!.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(poTransakcji.amount).toBe(transakcja!.amount)
  })
})

describe('hasło z instalacji i lista kontrolna', () => {
  const ZMIENNE = [
    'PAYLOAD_SECRET',
    'STRIPE_SECRET_KEY',
    'STRIPE_WEBHOOK_SECRET',
    'SEED_ADMIN_PASSWORD',
    'PLATNOSCI_TESTOWE_SEKRET',
    'SMTP_HOST',
  ] as const
  const zapamietane = new Map(ZMIENNE.map((nazwa) => [nazwa, process.env[nazwa]]))
  afterAll(() => {
    for (const [nazwa, wartosc] of zapamietane) {
      if (wartosc === undefined) delete process.env[nazwa]
      else process.env[nazwa] = wartosc
    }
  })

  it('porównanie skrótu hasła zgadza się z zapisem Payload', async () => {
    const email = nowyEmail('skrot')
    const haslo = noweHaslo()
    const konto = await payload.create({
      collection: 'users',
      data: { email, password: haslo, roles: ['customer'] },
      overrideAccess: true,
    })
    const zapis = (await payload.findByID({
      collection: 'users',
      id: konto.id,
      overrideAccess: true,
      showHiddenFields: true,
    })) as { hash?: string; salt?: string }
    expect(zapis.hash).toEqual(expect.any(String))
    expect(await czyHasloPasuje(haslo, zapis.salt!, zapis.hash!)).toBe(true)
    expect(await czyHasloPasuje(`${haslo}x`, zapis.salt!, zapis.hash!)).toBe(false)
    expect(await czyHasloPasuje(haslo, zapis.salt!, 'pbkdf2-sha256-v1:zz')).toBe(false)
  })

  it('wykrywa konto z hasłem z instalacji; po zmianie hasła ostrzeżenie znika', async () => {
    const email = nowyEmail('instalacyjne')
    const hasloInstalacyjne = noweHaslo()
    process.env.SEED_ADMIN_PASSWORD = hasloInstalacyjne
    await utworzAdministratora(payload, { email, haslo: hasloInstalacyjne })
    const { docs } = await payload.find({
      collection: 'users',
      where: { email: { equals: email } },
      limit: 1,
      overrideAccess: true,
    })
    const konto = docs[0]!
    expect(await czyHasloZInstalacji(payload, konto.id)).toBe(true)

    await payload.update({
      collection: 'users',
      id: konto.id,
      data: { password: noweHaslo() },
      overrideAccess: true,
    })
    expect(await czyHasloZInstalacji(payload, konto.id)).toBe(false)

    delete process.env.SEED_ADMIN_PASSWORD
    expect(await czyHasloZInstalacji(payload, konto.id)).toBe(false)
  })

  it('lista kontrolna ocenia konfigurację i nie zawiera żadnej wartości sekretu', async () => {
    const admin = await administrator(payload)
    const sekrety = {
      PAYLOAD_SECRET: `sekret-payload-${randomUUID()}-${randomUUID()}`,
      STRIPE_SECRET_KEY: `klucz-stripe-${randomUUID()}`,
      SEED_ADMIN_PASSWORD: `haslo-seed-${randomUUID()}`,
      PLATNOSCI_TESTOWE_SEKRET: `sekret-testowy-${randomUUID()}`,
      SMTP_HOST: `smtp-${randomUUID()}.example.pl`,
    }
    Object.assign(process.env, sekrety)
    delete process.env.STRIPE_WEBHOOK_SECRET

    const lista = await zbudujListeKontrolna(payload, admin.id)
    const stan = (klucz: string) => lista.punkty.find((p) => p.klucz === klucz)?.stan
    expect(stan('sekret')).toBe('gotowe')
    // Podgląd szkiców usunięty razem z PREVIEW_SECRET: punktu nie ma na liście.
    expect(stan('podglad')).toBeUndefined()
    expect(stan('poczta')).toBe('gotowe')
    // Jest klucz Stripe, ale bez sekretu webhooka: do zrobienia.
    expect(stan('stripe')).toBe('do-zrobienia')
    // Płatność testowa włączona poza produkcją: do zrobienia.
    expect(stan('platnosc-testowa')).toBe('do-zrobienia')
    expect(stan('pokazowe')).toBe('do-zrobienia')
    expect(lista.doZrobienia).toBe(lista.punkty.filter((p) => p.stan === 'do-zrobienia').length)

    const tresc = JSON.stringify(lista)
    for (const wartosc of Object.values(sekrety)) expect(tresc).not.toContain(wartosc)

    process.env.PAYLOAD_SECRET = 'za-krotki'
    process.env.SMTP_HOST = ''
    delete process.env.STRIPE_SECRET_KEY
    delete process.env.PLATNOSCI_TESTOWE_SEKRET
    const druga = await zbudujListeKontrolna(payload, admin.id)
    const stan2 = (klucz: string) => druga.punkty.find((p) => p.klucz === klucz)?.stan
    expect(stan2('sekret')).toBe('do-zrobienia')
    expect(stan2('poczta')).toBe('do-zrobienia')
    expect(stan2('stripe')).toBe('informacja')
    expect(stan2('platnosc-testowa')).toBe('gotowe')
  })
})

describe('kolor filamentu „chwilowo brak”', () => {
  it('warstwa danych zwraca dostepny: false, a zamówienie w tym kolorze jest odrzucane', async () => {
    const { koszyk, sekret } = await koszykGoscia(payload)
    const pozycja = koszyk.items?.[0]
    const idWariantu = typeof pozycja?.variant === 'object' ? pozycja.variant?.id : pozycja?.variant
    const wariant = await payload.findByID({
      collection: 'variants',
      id: idWariantu!,
      depth: 1,
      overrideAccess: true,
    })
    const kolor = (wariant.options ?? [])
      .map((o) => (typeof o === 'object' ? o : null))
      .find((o) => o && typeof o.hex === 'string' && o.hex.length > 0)
    expect(kolor).toBeTruthy()

    await payload.update({
      collection: 'variantOptions',
      id: kolor!.id,
      data: { chwilowoBrak: true },
      overrideAccess: true,
    })
    try {
      const produkt = await zapytajProdukt(payload, 'wazon-spirala')
      const wSklepie = produkt?.kolory.find((k) => k.nazwa === kolor!.label)
      expect(wSklepie?.dostepny).toBe(false)
      expect(produkt?.kolory.filter((k) => k.dostepny)).toHaveLength(4)

      const wynik = await zloz(payload, daneZamowienia({ id: koszyk.id, sekret }))
      expect(wynik.status).toBe(409)
      expect(wynik.tresc.rodzaj).toBe('blad')
      expect(JSON.stringify(wynik.tresc)).toContain('chwilowo niedostępny')
      expect(JSON.stringify(wynik.tresc)).toContain(kolor!.label)
    } finally {
      await payload.update({
        collection: 'variantOptions',
        id: kolor!.id,
        data: { chwilowoBrak: false },
        overrideAccess: true,
      })
    }

    // Po przywróceniu koloru to samo zamówienie przechodzi.
    const ponownie = await zloz(payload, daneZamowienia({ id: koszyk.id, sekret }))
    expect(ponownie.status).toBe(201)
  })
})

describe('ustawienia sklepu', () => {
  it('nowe pola publiczne: tekst na akcencie, telefon, sprzedawca; własny akcent przechodzi', async () => {
    const przed = await payload.findGlobal({
      slug: 'ustawienia-sklepu',
      depth: 0,
      overrideAccess: true,
    })
    try {
      await payload.updateGlobal({
        slug: 'ustawienia-sklepu',
        data: {
          // Własny kolor odcinający się od tła w obu motywach (#1A2B3C ginie na nocnym tle).
          akcent: '#2563eb',
          telefon: '600 100 200',
          sprzedawca: {
            nazwa: 'Warstwa Perun Kowalski',
            nip: '526-025-02-74',
            ulica: 'Długa 1',
            kodPocztowy: '30-001',
            miasto: 'Kraków',
          },
        },
        overrideAccess: true,
      })
      const u = await zapytajUstawienia(payload)
      expect(u.akcent).toBe('#2563EB')
      expect(u.naAkcencie).toBe('#FFFFFF')
      expect(u.telefon).toBe('600 100 200')
      expect(u.sprzedawca).toMatchObject({ nazwa: 'Warstwa Perun Kowalski', miasto: 'Kraków' })
      expect(u.logo).toBeNull()
    } finally {
      await payload.updateGlobal({
        slug: 'ustawienia-sklepu',
        data: { akcent: przed.akcent, telefon: przed.telefon, sprzedawca: przed.sprzedawca },
        overrideAccess: true,
      })
    }
  })

  it('zapis odrzuca zły NIP, zły numer rachunku i kolor spoza formatu', async () => {
    const zapisz = (data: Record<string, unknown>) =>
      payload.updateGlobal({ slug: 'ustawienia-sklepu', data, overrideAccess: true })
    await expect(zapisz({ sprzedawca: { nip: '5260250275' } })).rejects.toThrow()
    await expect(
      zapisz({ platnosci: { numerRachunku: 'PL61109010140000071219812875' } }),
    ).rejects.toThrow()
    await expect(zapisz({ akcent: 'pomarańczowy' })).rejects.toThrow()
    await expect(zapisz({ telefon: '12345' })).rejects.toThrow()
  })
})
