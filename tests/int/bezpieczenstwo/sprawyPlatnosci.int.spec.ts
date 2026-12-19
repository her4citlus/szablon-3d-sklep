// @vitest-environment node
/**
 * Sprawy „płatność do sprawdzenia” jako osobne wpisy (kolekcja `sprawy-platnosci`):
 * - nowa sprawa nie nadpisuje starszej (dawniej jeden znacznik w zamówieniu ginął po kolejnej);
 * - powtórzone zdarzenie dostawcy (ten sam klucz) nie tworzy drugiego wpisu ani e-maila — także
 *   przy sprawach na przemian (A, B, A) i dwóch równoległych dostawach (unikalny indeks w bazie);
 * - sprzedawca rozstrzyga sprawę w panelu; stan zamówienia się nie zmienia;
 * - pulpit i lista zamówień liczą zamówienia z co najmniej jedną nierozstrzygniętą sprawą;
 * - sprawy widzi i zmienia tylko administrator.
 */
import { randomUUID } from 'crypto'
import type { Payload, PayloadRequest, SendEmailOptions, Where } from 'payload'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { wyczyscLimity } from '@/lib/bezpieczenstwo/limitProb'
import { WARUNEK_SPRAW_DO_SPRAWDZENIA, pobierzPlatnosciDoSprawdzenia } from '@/panel/pulpit/dane'
import {
  PARAMETR_SPRAW,
  SPRAWY_DO_SPRAWDZENIA,
  adresZamowienZeSprawami,
} from '@/panel/zamowienie/filtrSpraw'
import { kluczSprawy, oznaczDoWyjasnienia, sprawyZamowienia } from '@/platnosci/doWyjasnienia'
import { odnotujSprawePoPlatnosci } from '@/platnosci/sprawyPoPlatnosci'
import { warunkowaZmianaStatusu } from '@/platnosci/przejscieStanu'
import { dostawcaTestowy } from '@/platnosci/testowy'
import type { ZdarzenieDoWyjasnienia } from '@/platnosci/typy'
import type { Order, Transaction, User } from '@/payload-types'
import { rest, zalogujRest } from '../../helpers/rest'
import {
  daneZamowienia,
  koszykKlienta,
  payloadTestowy,
  zamowienieGoscia,
  zloz,
} from '../../helpers/zamowienia'

let payload: Payload
let poprzedniEmail: string | null | undefined
const SPRZEDAWCA = 'sprzedawca-sprawy@pracownia-warstwa.pl'

beforeAll(async () => {
  payload = await payloadTestowy()
  poprzedniEmail = (await payload.findGlobal({ slug: 'ustawienia-sklepu', depth: 0 })).email
  // Adres spoza domen przykładowych — na adres z zasiewu (example.com) sklep nic nie wysyła.
  await payload.updateGlobal({ slug: 'ustawienia-sklepu', data: { email: SPRZEDAWCA } })
})

afterAll(async () => {
  await payload.updateGlobal({ slug: 'ustawienia-sklepu', data: { email: poprzedniEmail } })
})

afterEach(() => {
  vi.restoreAllMocks()
})

async function zamowienieTestowe(): Promise<{ zamowienie: Order; transakcja: Transaction }> {
  const zamowienie = await zamowienieGoscia(payload, { platnosc: { dostawca: 'testowy' } })
  const transakcje = await payload.find({
    collection: 'transactions',
    where: { order: { equals: zamowienie.id } },
    depth: 0,
  })
  const transakcja = transakcje.docs[0]
  if (!transakcja?.idPlatnosci) throw new Error('Brak transakcji z idPlatnosci')
  return { zamowienie, transakcja }
}

const zdarzenie = (
  powod: ZdarzenieDoWyjasnienia['powod'],
  idPlatnosci: string,
  kwotaGrosze: number | null,
): ZdarzenieDoWyjasnienia => ({
  rodzaj: 'do-wyjasnienia',
  powod,
  idZdarzenia: `evt_${randomUUID()}`,
  idPlatnosci,
  kwotaGrosze,
  waluta: 'pln',
  szczegoly: ['Zdarzenie testowe.'],
})

const doSprzedawcy = (spy: { mock: { calls: unknown[][] } }): SendEmailOptions[] =>
  spy.mock.calls.map(([w]) => w as SendEmailOptions).filter((w) => w.to === SPRZEDAWCA)

/** Filtr bazowy listy zamówień z konfiguracji kolekcji, wywołany tak jak w widoku listy panelu. */
async function filtrBazowyListy(zapytanie: Record<string, unknown>): Promise<Where | null> {
  const filtr = payload.collections.orders.config.admin.baseFilter
  if (!filtr) throw new Error('Kolekcja zamówień nie ma filtru bazowego listy')
  const req = { query: zapytanie, payload } as unknown as PayloadRequest
  return filtr({ req, limit: 10, page: 1, sort: 'createdAt' })
}

async function administratorZTokenem(): Promise<{ user: User; token: string }> {
  wyczyscLimity()
  const haslo = `Haslo-${randomUUID()}`
  const user = await payload.create({
    collection: 'users',
    data: {
      email: `admin-sprawy-${randomUUID().slice(0, 8)}@test.local`,
      password: haslo,
      roles: ['admin'],
    },
    overrideAccess: true,
  })
  const token = await zalogujRest(user.email, haslo, `10.7.${Math.floor(Math.random() * 250)}.1`)
  return { user, token }
}

describe('każda sprawa to osobny, trwały wpis', () => {
  it('zwrot po „kwota niezgodna” nie usuwa pierwszej sprawy; obie mają swoje dane', async () => {
    const { zamowienie, transakcja } = await zamowienieTestowe()
    const id = transakcja.idPlatnosci!
    expect(
      await oznaczDoWyjasnienia(payload, zamowienie.id, {
        powod: 'kwota-niezgodna',
        dostawca: 'testowy',
        idPlatnosci: id,
        kwotaGrosze: 100,
        waluta: 'pln',
      }),
    ).toBe(true)
    expect(
      await oznaczDoWyjasnienia(payload, zamowienie.id, {
        powod: 'zwrot',
        dostawca: 'testowy',
        idPlatnosci: id,
        kwotaGrosze: 5000,
        waluta: 'PLN',
      }),
    ).toBe(true)

    const sprawy = await sprawyZamowienia(payload, zamowienie.id)
    expect(sprawy).toHaveLength(2)
    expect(sprawy[0]).toMatchObject({
      powod: 'kwota-niezgodna',
      kwotaGrosze: 100,
      waluta: 'PLN',
      dostawca: 'testowy',
      idPlatnosci: id,
      rozstrzygnieta: false,
    })
    expect(sprawy[1]).toMatchObject({ powod: 'zwrot', kwotaGrosze: 5000, idPlatnosci: id })
    expect(sprawy.every((s) => Boolean(s.zgloszonoO))).toBe(true)
    // Zamówienie bez zmian: sprawa nie dotyka stanu ani płatności.
    const po = await payload.findByID({ collection: 'orders', id: zamowienie.id, depth: 0 })
    expect(po.status).toBe('oczekuje-na-platnosc')
  })

  it('kolejny częściowy zwrot tej samej płatności (inna kwota) to nowa sprawa', async () => {
    const { zamowienie, transakcja } = await zamowienieTestowe()
    const sprawa = {
      powod: 'zwrot' as const,
      dostawca: 'testowy',
      idPlatnosci: transakcja.idPlatnosci!,
    }
    expect(
      await oznaczDoWyjasnienia(payload, zamowienie.id, { ...sprawa, kwotaGrosze: 1000 }),
    ).toBe(true)
    expect(
      await oznaczDoWyjasnienia(payload, zamowienie.id, { ...sprawa, kwotaGrosze: 2500 }),
    ).toBe(true)
    expect(
      await oznaczDoWyjasnienia(payload, zamowienie.id, { ...sprawa, kwotaGrosze: 1000 }),
    ).toBe(false)
    expect((await sprawyZamowienia(payload, zamowienie.id)).map((s) => s.kwotaGrosze)).toEqual([
      1000, 2500,
    ])
  })

  it('klucz sprawy: zamówienie, powód, id płatności i kwota', () => {
    const sprawa = {
      powod: 'spor' as const,
      dostawca: 'stripe',
      idPlatnosci: 'cs_1',
      kwotaGrosze: 700,
    }
    expect(kluczSprawy(5, sprawa)).toBe('5|spor|cs_1|700')
    expect(kluczSprawy(5, { ...sprawa, idPlatnosci: null, kwotaGrosze: null })).toBe('5|spor||')
    // Waluta i dostawca nie zmieniają klucza (jak dawne porównanie powtórki).
    expect(kluczSprawy(5, { ...sprawa, waluta: 'EUR', dostawca: 'inny' })).toBe(
      kluczSprawy(5, sprawa),
    )
  })

  it('id zamówienia inne niż dodatnia liczba całkowita kończy zapis błędem, bez wpisu', async () => {
    const sprawa = { powod: 'spor' as const, dostawca: 'testowy', idPlatnosci: 'x', kwotaGrosze: 1 }
    for (const zle of ['', '1e3', '0x10', '-1', '1.5', 'abc']) {
      await expect(oznaczDoWyjasnienia(payload, zle, sprawa), zle).rejects.toThrow(
        /nieprawidłowe id zamówienia/,
      )
    }
  })
})

describe('powtórki zdarzeń dostawcy', () => {
  it('sprawy na przemian (zwrot, spór, zwrot): dwa wpisy i dwa e-maile', async () => {
    const { zamowienie, transakcja } = await zamowienieTestowe()
    await warunkowaZmianaStatusu(payload, zamowienie.id, 'oczekuje-na-platnosc', 'oplacone')
    const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    const id = transakcja.idPlatnosci!
    const a = zdarzenie('zwrot', id, 5000)
    const b = zdarzenie('spor', id, 13599)

    expect(await odnotujSprawePoPlatnosci(payload, dostawcaTestowy, a)).toBe('odnotowano')
    expect(await odnotujSprawePoPlatnosci(payload, dostawcaTestowy, b)).toBe('odnotowano')
    expect(await odnotujSprawePoPlatnosci(payload, dostawcaTestowy, a)).toBe('powtorka')
    expect(await odnotujSprawePoPlatnosci(payload, dostawcaTestowy, b)).toBe('powtorka')

    expect((await sprawyZamowienia(payload, zamowienie.id)).map((s) => s.powod)).toEqual([
      'zwrot',
      'spor',
    ])
    expect(doSprzedawcy(wysylka)).toHaveLength(2)
  })

  it('dwie równoległe dostawy tego samego zdarzenia: jeden wpis, jeden e-mail', async () => {
    const { zamowienie, transakcja } = await zamowienieTestowe()
    await warunkowaZmianaStatusu(payload, zamowienie.id, 'oczekuje-na-platnosc', 'oplacone')
    const wysylka = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    const z = zdarzenie('zwrot-nieudany', transakcja.idPlatnosci!, 13599)

    const wyniki = await Promise.all([
      odnotujSprawePoPlatnosci(payload, dostawcaTestowy, z),
      odnotujSprawePoPlatnosci(payload, dostawcaTestowy, z),
    ])
    expect([...wyniki].sort()).toEqual(['odnotowano', 'powtorka'])
    expect(await sprawyZamowienia(payload, zamowienie.id)).toHaveLength(1)
    expect(doSprzedawcy(wysylka)).toHaveLength(1)
  })

  it('wyścig rozstrzyga baza: drugi wpis z tym samym kluczem zostaje odrzucony', async () => {
    const { zamowienie } = await zamowienieTestowe()
    const sprawa = {
      powod: 'spor' as const,
      dostawca: 'testowy',
      idPlatnosci: 'pi_wyscig',
      kwotaGrosze: 1,
    }
    const dane = {
      zamowienie: zamowienie.id,
      powod: sprawa.powod,
      dostawca: sprawa.dostawca,
      idPlatnosci: sprawa.idPlatnosci,
      kwotaGrosze: sprawa.kwotaGrosze,
      zgloszonoO: new Date().toISOString(),
      klucz: kluczSprawy(zamowienie.id, sprawa),
    }
    await payload.create({ collection: 'sprawy-platnosci', data: dane, overrideAccess: true })
    await expect(
      payload.create({ collection: 'sprawy-platnosci', data: dane, overrideAccess: true }),
    ).rejects.toThrow()
    // Ścieżka sklepu traktuje taki odrzucony wpis jako powtórkę, nie błąd.
    expect(await oznaczDoWyjasnienia(payload, zamowienie.id, sprawa)).toBe(false)
    expect(await sprawyZamowienia(payload, zamowienie.id)).toHaveLength(1)
  })

  it('błąd zapisu inny niż powtórka idzie dalej (dostawca ponowi)', async () => {
    const { zamowienie } = await zamowienieTestowe()
    vi.spyOn(payload, 'create').mockRejectedValueOnce(new Error('dysk pełny'))
    await expect(
      oznaczDoWyjasnienia(payload, zamowienie.id, {
        powod: 'zwrot',
        dostawca: 'testowy',
        idPlatnosci: 'pi_blad',
        kwotaGrosze: 10,
      }),
    ).rejects.toThrow('dysk pełny')
    expect(await sprawyZamowienia(payload, zamowienie.id)).toHaveLength(0)
  })
})

describe('rozstrzygnięcie w panelu', () => {
  it('administrator oznacza sprawę jako rozstrzygniętą z notatką; data ustawia się sama, stan zamówienia bez zmian', async () => {
    const { zamowienie, transakcja } = await zamowienieTestowe()
    const { user, token } = await administratorZTokenem()
    await oznaczDoWyjasnienia(payload, zamowienie.id, {
      powod: 'kwota-niezgodna',
      dostawca: 'testowy',
      idPlatnosci: transakcja.idPlatnosci!,
      kwotaGrosze: 100,
      waluta: 'PLN',
    })
    const [sprawa] = await sprawyZamowienia(payload, zamowienie.id)

    const odp = await rest('PATCH', `/sprawy-platnosci/${sprawa!.id}`, {
      token,
      body: {
        rozstrzygnieta: true,
        notatka: 'Klient dopłacił przelewem.',
        powod: 'spor',
        kwotaGrosze: 1,
      },
    })
    expect(odp.status).toBe(200)
    const po = (await sprawyZamowienia(payload, zamowienie.id))[0]!
    expect(po.rozstrzygnieta).toBe(true)
    expect(po.rozstrzygnietoO).toBeTruthy()
    expect(po.notatka).toBe('Klient dopłacił przelewem.')
    expect(typeof po.rozstrzygnal === 'object' ? po.rozstrzygnal?.id : po.rozstrzygnal).toBe(
      user.id,
    )
    // Dane sprawy od dostawcy są tylko do odczytu, także dla administratora.
    expect(po.powod).toBe('kwota-niezgodna')
    expect(po.kwotaGrosze).toBe(100)
    const zamowieniePo = await payload.findByID({
      collection: 'orders',
      id: zamowienie.id,
      depth: 0,
    })
    expect(zamowieniePo.status).toBe('oczekuje-na-platnosc')
    expect(zamowieniePo.platnosc).toEqual(zamowienie.platnosc)

    // Ponowne otwarcie czyści datę rozstrzygnięcia.
    await rest('PATCH', `/sprawy-platnosci/${sprawa!.id}`, {
      token,
      body: { rozstrzygnieta: false },
    })
    const otwarta = (await sprawyZamowienia(payload, zamowienie.id))[0]!
    expect(otwarta.rozstrzygnieta).toBe(false)
    expect(otwarta.rozstrzygnietoO ?? null).toBeNull()
  })

  it('administrator nie tworzy ani nie usuwa spraw przez API', async () => {
    const { zamowienie } = await zamowienieTestowe()
    const { token } = await administratorZTokenem()
    await oznaczDoWyjasnienia(payload, zamowienie.id, {
      powod: 'spor',
      dostawca: 'testowy',
      idPlatnosci: 'pi_usun',
      kwotaGrosze: 5,
    })
    const [sprawa] = await sprawyZamowienia(payload, zamowienie.id)
    const nowa = await rest('POST', '/sprawy-platnosci', {
      token,
      body: { zamowienie: zamowienie.id, powod: 'zwrot', klucz: 'reczny' },
    })
    expect(nowa.status).toBe(403)
    expect((await rest('DELETE', `/sprawy-platnosci/${sprawa!.id}`, { token })).status).toBe(403)
    expect(await sprawyZamowienia(payload, zamowienie.id)).toHaveLength(1)
  })
})

describe('pulpit i lista zamówień', () => {
  it('zamówienie z dwiema sprawami liczone raz; znika dopiero po rozstrzygnięciu obu', async () => {
    const { zamowienie, transakcja } = await zamowienieTestowe()
    const id = transakcja.idPlatnosci!
    await oznaczDoWyjasnienia(payload, zamowienie.id, {
      powod: 'kwota-niezgodna',
      dostawca: 'testowy',
      idPlatnosci: id,
      kwotaGrosze: 100,
    })
    await oznaczDoWyjasnienia(payload, zamowienie.id, {
      powod: 'zwrot',
      dostawca: 'testowy',
      idPlatnosci: id,
      kwotaGrosze: 200,
    })

    const otwarte = await payload.find({
      collection: 'sprawy-platnosci',
      where: { rozstrzygnieta: { equals: false } },
      pagination: false,
      depth: 0,
      select: { zamowienie: true },
    })
    const zamowieniaZOtwartymi = new Set(
      otwarte.docs.map((s) => (typeof s.zamowienie === 'object' ? s.zamowienie.id : s.zamowienie)),
    )
    const pulpit = await pobierzPlatnosciDoSprawdzenia(payload, 1000)
    expect(pulpit.lacznie).toBe(zamowieniaZOtwartymi.size)
    const wiersze = pulpit.lista.filter((p) => p.id === zamowienie.id)
    expect(wiersze).toHaveLength(1)
    expect(wiersze[0]).toMatchObject({ numer: zamowienie.numer, sprawy: 2 })
    expect(wiersze[0]!.powod).toContain('inną kwotę')

    const lista = await payload.find({
      collection: 'orders',
      where: WARUNEK_SPRAW_DO_SPRAWDZENIA,
      limit: 1000,
      depth: 0,
    })
    expect(lista.docs.filter((z) => z.id === zamowienie.id)).toHaveLength(1)
    expect(lista.totalDocs).toBe(zamowieniaZOtwartymi.size)

    const [pierwsza, druga] = await sprawyZamowienia(payload, zamowienie.id)
    await payload.update({
      collection: 'sprawy-platnosci',
      id: pierwsza!.id,
      data: { rozstrzygnieta: true },
    })
    const poJednej = await pobierzPlatnosciDoSprawdzenia(payload, 1000)
    expect(poJednej.lista.find((p) => p.id === zamowienie.id)).toMatchObject({ sprawy: 1 })

    await payload.update({
      collection: 'sprawy-platnosci',
      id: druga!.id,
      data: { rozstrzygnieta: true },
    })
    const poObu = await pobierzPlatnosciDoSprawdzenia(payload, 1000)
    expect(poObu.lista.map((p) => p.id)).not.toContain(zamowienie.id)
    expect(poObu.lacznie).toBe(pulpit.lacznie - 1)
  })

  it('filtr listy zamówień w panelu (adres z pulpitu) działa przez REST dla administratora', async () => {
    const { zamowienie } = await zamowienieTestowe()
    const { token } = await administratorZTokenem()
    await oznaczDoWyjasnienia(payload, zamowienie.id, {
      powod: 'brak-potwierdzenia',
      dostawca: 'testowy',
      idPlatnosci: null,
    })
    const odp = await rest(
      'GET',
      `/orders?where[sprawyPlatnosci.rozstrzygnieta][equals]=false&limit=1000&depth=0`,
      { token },
    )
    expect(odp.status).toBe(200)
    const docs = odp.json.docs as Order[]
    expect(docs.map((z) => z.id)).toContain(zamowienie.id)
  })

  it('skrót listy niesie parametr `sprawy`, nie warunek `where` (okno „Filtry” panelu go nie zna)', () => {
    const adres = new URL(adresZamowienZeSprawami(), 'http://sklep.test')
    expect(adres.pathname).toBe('/admin/collections/orders')
    expect(adres.searchParams.get(PARAMETR_SPRAW)).toBe(SPRAWY_DO_SPRAWDZENIA)
    expect([...adres.searchParams.keys()].some((k) => k.startsWith('where'))).toBe(false)
  })

  it('filtr bazowy listy zamówień: tylko `?sprawy=do-sprawdzenia` zawęża listę, warunkiem pulpitu', async () => {
    const { zamowienie } = await zamowienieTestowe()
    const { user } = await administratorZTokenem()
    await oznaczDoWyjasnienia(payload, zamowienie.id, {
      powod: 'brak-potwierdzenia',
      dostawca: 'testowy',
      idPlatnosci: null,
    })
    const bezSpraw = await zamowienieTestowe()

    const warunek = await filtrBazowyListy({ [PARAMETR_SPRAW]: SPRAWY_DO_SPRAWDZENIA })
    expect(warunek).toEqual(WARUNEK_SPRAW_DO_SPRAWDZENIA)
    // Lista panelu pyta z uprawnieniami zalogowanego administratora (overrideAccess: false).
    const { docs } = await payload.find({
      collection: 'orders',
      where: warunek!,
      user,
      overrideAccess: false,
      pagination: false,
      depth: 0,
      select: { numer: true },
    })
    const id = docs.map((z) => z.id)
    expect(id).toContain(zamowienie.id)
    expect(id).not.toContain(bezSpraw.zamowienie.id)

    for (const zapytanie of [
      {},
      { [PARAMETR_SPRAW]: 'tak' },
      { [PARAMETR_SPRAW]: [SPRAWY_DO_SPRAWDZENIA] },
      { [PARAMETR_SPRAW]: { equals: SPRAWY_DO_SPRAWDZENIA } },
    ]) {
      expect(await filtrBazowyListy(zapytanie)).toBeNull()
    }
  })
})

describe('dostęp: tylko administrator', () => {
  let klient: { user: User; token: string; zamowienie: Order }

  beforeAll(async () => {
    wyczyscLimity()
    const haslo = `Haslo-${randomUUID()}`
    const user = await payload.create({
      collection: 'users',
      data: {
        email: `perun-sprawy-${randomUUID().slice(0, 8)}@test.local`,
        password: haslo,
        roles: ['customer'],
      },
      overrideAccess: true,
    })
    const koszyk = await koszykKlienta(payload, user)
    const wynik = await zloz(payload, daneZamowienia({ id: koszyk.id }, { email: user.email }), {
      uzytkownik: user,
    })
    if (wynik.tresc.rodzaj !== 'instrukcja') throw new Error(JSON.stringify(wynik.tresc))
    const zamowienie = await payload.findByID({
      collection: 'orders',
      id: wynik.tresc.zamowienie.id,
      depth: 0,
    })
    await oznaczDoWyjasnienia(payload, zamowienie.id, {
      powod: 'zwrot',
      dostawca: 'przelew',
      idPlatnosci: null,
      kwotaGrosze: 300,
    })
    const token = await zalogujRest(user.email, haslo, `10.8.${Math.floor(Math.random() * 250)}.1`)
    klient = { user, token, zamowienie }
  })

  it('gość i klient nie czytają spraw przez API kolekcji', async () => {
    const [sprawa] = await sprawyZamowienia(payload, klient.zamowienie.id)
    expect((await rest('GET', '/sprawy-platnosci')).status).toBe(403)
    expect((await rest('GET', `/sprawy-platnosci/${sprawa!.id}`)).status).toBe(403)
    expect((await rest('GET', '/sprawy-platnosci', { token: klient.token })).status).toBe(403)
    expect(
      (await rest('GET', `/sprawy-platnosci/${sprawa!.id}`, { token: klient.token })).status,
    ).toBe(403)
    const zmiana = await rest('PATCH', `/sprawy-platnosci/${sprawa!.id}`, {
      token: klient.token,
      body: { rozstrzygnieta: true },
    })
    expect(zmiana.status).toBe(403)
    expect((await sprawyZamowienia(payload, klient.zamowienie.id))[0]!.rozstrzygnieta).toBe(false)
  })

  it('klient nie widzi spraw w swoim zamówieniu (także z depth) i nie filtruje po nich', async () => {
    for (const depth of [0, 2]) {
      const odp = await rest('GET', `/orders/${klient.zamowienie.id}?depth=${depth}`, {
        token: klient.token,
      })
      expect(odp.status).toBe(200)
      expect(odp.json).not.toHaveProperty('sprawyPlatnosci')
      expect(JSON.stringify(odp.json)).not.toContain('sprawyPlatnosci')
    }
    const filtr = await rest('GET', '/orders?where[sprawyPlatnosci.rozstrzygnieta][equals]=false', {
      token: klient.token,
    })
    // Zapytanie po polu bez dostępu jest odrzucane — inaczej klient poznałby istnienie sprawy.
    expect(filtr.status).toBeGreaterThanOrEqual(400)
  })

  it('filtr spraw z adresu listy nic nie odsłania klientowi (REST i zapytanie listy panelu)', async () => {
    // REST nie używa filtru bazowego panelu: parametr `sprawy` jest pomijany, klient widzi swoje
    // zamówienia bez spraw — tak samo jak bez parametru.
    const zParametrem = await rest(
      'GET',
      `/orders?${PARAMETR_SPRAW}=${SPRAWY_DO_SPRAWDZENIA}&depth=0&limit=100`,
      { token: klient.token },
    )
    expect(zParametrem.status).toBe(200)
    const docs = zParametrem.json.docs as Order[]
    expect(docs.map((z) => z.id)).toEqual([klient.zamowienie.id])
    expect(JSON.stringify(zParametrem.json)).not.toContain('sprawyPlatnosci')

    // Gdyby klient dotarł do zapytania listy panelu, warunek przez pole join zostałby odrzucony.
    const warunek = await filtrBazowyListy({ [PARAMETR_SPRAW]: SPRAWY_DO_SPRAWDZENIA })
    await expect(
      payload.find({
        collection: 'orders',
        where: warunek!,
        user: klient.user,
        overrideAccess: false,
        depth: 0,
      }),
    ).rejects.toThrow()
  })
})
