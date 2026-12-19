// @vitest-environment node
/**
 * Powiadomienia na Discord (Ustawienia sklepu → Powiadomienia): wiadomość po złożeniu zamówienia
 * i po zaksięgowaniu wpłaty. Adres webhooka to sekret — tylko administrator go widzi i zapisuje,
 * nie ma go w publicznym API ani w danych witryny, nie trafia do logu. Tylko adresy Discorda
 * (SSRF), bez przekierowań, limit 5 s, bez wzmianek; błąd nie blokuje zamówienia.
 * Sieć jest atrapą (`fetch` podmieniony) — nic nie wychodzi z procesu.
 */
import { randomUUID } from 'crypto'
import type { Payload } from 'payload'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { adresWebhookaDiscord, walidujWebhookDiscord } from '@/lib/powiadomienia/adresDiscord'
import { zapytajUstawienia } from '@/lib/sklep/zapytania'
import { zapytajUrlop } from '@/lib/sklep/urlopWitryny'
import { bezWzmianek, wiadomoscONowymZamowieniu, wyslijNaDiscord } from '@/lib/zamowienie/discord'
import { wykonajPrzejscie } from '@/panel/zamowienie/przejscie'
import type { Order, User } from '@/payload-types'
import { rest, zalogujRest } from '../../helpers/rest'
import {
  administrator,
  daneZamowienia,
  koszykGoscia,
  nowyKlient,
  payloadTestowy,
  zamowienieGoscia,
  zloz,
} from '../../helpers/zamowienia'

const TOKEN = `TAJNY-token_${randomUUID().replace(/-/g, '')}`
const WEBHOOK = `https://discord.com/api/webhooks/123456789012345678/${TOKEN}`

let payload: Payload
let admin: User
let tokenAdmina: string
let tokenKlienta: string

const losoweIp = (): string =>
  `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.33`

async function ustawWebhook(adres: string | null) {
  await payload.updateGlobal({
    slug: 'ustawienia-sklepu',
    data: { powiadomienia: { webhookDiscord: adres } },
    overrideAccess: true,
  })
}

type Wywolanie = [string, RequestInit]
function atrapaFetch(
  odpowiedz: () => Promise<Response> = async () => new Response(null, { status: 204 }),
) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async () => odpowiedz())
}
const doDiscorda = (fetchSpy: { mock: { calls: unknown[][] } }): Wywolanie[] =>
  fetchSpy.mock.calls
    .map((w) => w as Wywolanie)
    .filter(([adres]) => String(adres).startsWith('https://discord.com/'))
const tresc = (w: Wywolanie): { content: string; allowed_mentions: unknown } =>
  JSON.parse(String(w[1].body)) as { content: string; allowed_mentions: unknown }

/** Wszystko, co trafiło do logu (ostrzeżenia i błędy), jako jeden tekst. */
function spiszLog() {
  const warn = vi.spyOn(payload.logger, 'warn')
  const error = vi.spyOn(payload.logger, 'error')
  return () => JSON.stringify([...warn.mock.calls, ...error.mock.calls])
}

beforeAll(async () => {
  payload = await payloadTestowy()
  admin = await administrator(payload)
  const email = `discord-${randomUUID().slice(0, 8)}@test.local`
  const haslo = `Haslo-${randomUUID()}`
  await payload.create({
    collection: 'users',
    data: { email, password: haslo, roles: ['admin'] },
    overrideAccess: true,
  })
  tokenAdmina = await zalogujRest(email, haslo, losoweIp())
  const klient = await nowyKlient(payload, 'discord')
  const hasloKlienta = `Haslo-${randomUUID()}`
  await payload.update({
    collection: 'users',
    id: klient.id,
    data: { password: hasloKlienta },
    overrideAccess: true,
  })
  tokenKlienta = await zalogujRest(klient.email, hasloKlienta, losoweIp())
  await ustawWebhook(WEBHOOK)
})

afterAll(async () => {
  await ustawWebhook(null)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('adres webhooka — tylko Discord (SSRF)', () => {
  it('przyjmuje discord.com i discordapp.com, puste pole też', () => {
    expect(adresWebhookaDiscord(WEBHOOK)).toBe(WEBHOOK)
    expect(adresWebhookaDiscord(`  ${WEBHOOK.replace('discord.com', 'discordapp.com')} `)).toBe(
      WEBHOOK.replace('discord.com', 'discordapp.com'),
    )
    expect(walidujWebhookDiscord('')).toBe(true)
    expect(walidujWebhookDiscord(null)).toBe(true)
  })

  it.each([
    ['http zamiast https', WEBHOOK.replace('https:', 'http:')],
    ['obca domena', WEBHOOK.replace('discord.com', 'discord.com.zly.pl')],
    ['login w adresie', WEBHOOK.replace('https://', 'https://discord.com@')],
    ['port', WEBHOOK.replace('discord.com', 'discord.com:8443')],
    ['adres IP', WEBHOOK.replace('discord.com', '127.0.0.1')],
    ['inna ścieżka', 'https://discord.com/api/users/123456789012345678'],
    ['przejście katalogu', `https://discord.com/api/webhooks/../../x/123456789012345678/${TOKEN}`],
    ['parametry', `${WEBHOOK}?wait=true`],
    ['podkatalog', 'https://ptb.discord.com/api/webhooks/123456789012345678/abc'],
  ])('odrzuca: %s', (_opis, adres) => {
    expect(adresWebhookaDiscord(adres)).toBeNull()
    expect(walidujWebhookDiscord(adres)).toMatch(/discord\.com\/api\/webhooks/)
  })

  it('panel (REST) nie zapisze adresu spoza Discorda', async () => {
    const odp = await rest('POST', '/globals/ustawienia-sklepu', {
      token: tokenAdmina,
      body: { powiadomienia: { webhookDiscord: 'https://169.254.169.254/api/webhooks/1/abc' } },
    })
    expect(odp.status).toBe(400)
    const ustawienia = await payload.findGlobal({ slug: 'ustawienia-sklepu', overrideAccess: true })
    expect(ustawienia.powiadomienia?.webhookDiscord).toBe(WEBHOOK)
  })
})

describe('adres webhooka to sekret', () => {
  it('gość i klient nie dostają go w /api/globals/ustawienia-sklepu, administrator dostaje', async () => {
    const gosc = await rest('GET', '/globals/ustawienia-sklepu?depth=0')
    expect(gosc.status).toBe(200)
    expect(gosc.json).not.toHaveProperty('powiadomienia')
    expect(JSON.stringify(gosc.json)).not.toContain(TOKEN)

    const klient = await rest('GET', '/globals/ustawienia-sklepu?depth=0', { token: tokenKlienta })
    expect(JSON.stringify(klient.json)).not.toContain(TOKEN)

    const adm = await rest('GET', '/globals/ustawienia-sklepu?depth=0', { token: tokenAdmina })
    expect((adm.json.powiadomienia as { webhookDiscord?: string }).webhookDiscord).toBe(WEBHOOK)
  })

  it('klient nie zmieni adresu webhooka', async () => {
    const odp = await rest('POST', '/globals/ustawienia-sklepu', {
      token: tokenKlienta,
      body: { powiadomienia: { webhookDiscord: WEBHOOK.replace('123456789012345678', '999999') } },
    })
    expect(odp.status).toBe(403)
    const ustawienia = await payload.findGlobal({ slug: 'ustawienia-sklepu', overrideAccess: true })
    expect(ustawienia.powiadomienia?.webhookDiscord).toBe(WEBHOOK)
  })

  it('dane przekazywane do witryny nie zawierają adresu', async () => {
    expect(JSON.stringify(await zapytajUstawienia(payload))).not.toContain(TOKEN)
    expect(JSON.stringify(await zapytajUrlop(payload))).not.toContain(TOKEN)
  })
})

describe('wiadomość po złożeniu zamówienia', () => {
  it('numer, kwota, płatność, dostawa, pozycje, odnośnik do panelu; z klienta tylko imię i miasto', async () => {
    vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    const fetchSpy = atrapaFetch()
    const { koszyk, sekret } = await koszykGoscia(payload)
    const wynik = await zloz(payload, daneZamowienia({ id: koszyk.id, sekret }))
    expect(wynik.status).toBe(201)
    if (wynik.tresc.rodzaj !== 'instrukcja') throw new Error('oczekiwano instrukcji przelewu')
    const { id, numer } = wynik.tresc.zamowienie

    const wywolania = doDiscorda(fetchSpy)
    expect(wywolania).toHaveLength(1)
    const [adres, opcje] = wywolania[0]!
    expect(adres).toBe(WEBHOOK)
    expect(opcje.method).toBe('POST')
    expect(opcje.redirect).toBe('error')
    expect(opcje.signal).toBeInstanceOf(AbortSignal)
    const { content, allowed_mentions } = tresc(wywolania[0]!)
    expect(allowed_mentions).toEqual({ parse: [] })
    // formatujCene wstawia twardą spację przed „zł”.
    const tekst = content.replace(/ /g, ' ')
    expect(tekst).toContain(String(numer))
    expect(tekst).toContain('135,99 zł')
    expect(tekst).toContain('Przelew lub BLIK na telefon')
    expect(tekst).toContain('InPost Paczkomat')
    expect(tekst).toContain('Wazon Spirala (Musztarda, 24 cm) × 1')
    expect(tekst).toContain(`/admin/collections/orders/${id}`)
    expect(tekst).toContain('Anna, Kraków')
    for (const zakazane of ['Testowa', 'Długa', '600 100 200', 'kupujacy@test.local', 'KRA01M']) {
      expect(tekst).not.toContain(zakazane)
    }
  })

  it('awaria Discorda (wyjątek albo kod 500): zamówienie powstaje, w logu bez adresu webhooka', async () => {
    vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    for (const odpowiedz of [
      async () => {
        throw new TypeError(`fetch failed ${WEBHOOK}`)
      },
      async () => new Response('nie', { status: 500 }),
    ]) {
      const fetchSpy = atrapaFetch(odpowiedz)
      const log = spiszLog()
      const { koszyk, sekret } = await koszykGoscia(payload)
      const wynik = await zloz(payload, daneZamowienia({ id: koszyk.id, sekret }))
      expect(wynik.status).toBe(201)
      expect(doDiscorda(fetchSpy)).toHaveLength(1)
      expect(log()).toMatch(/Discord/)
      expect(log()).not.toContain(TOKEN)
      vi.restoreAllMocks()
    }
  })

  it('bez adresu w Ustawieniach nic nie wysyła i nic nie loguje jako błąd', async () => {
    await ustawWebhook(null)
    try {
      vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
      const fetchSpy = atrapaFetch()
      const { koszyk, sekret } = await koszykGoscia(payload)
      const wynik = await zloz(payload, daneZamowienia({ id: koszyk.id, sekret }))
      expect(wynik.status).toBe(201)
      expect(fetchSpy).not.toHaveBeenCalled()
    } finally {
      await ustawWebhook(WEBHOOK)
    }
  })

  it('limit czasu 5 s: wisząca odpowiedź kończy się wpisem w logu, nie zawieszeniem', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      (_adres, opcje) =>
        new Promise((_ok, blad) => {
          opcje?.signal?.addEventListener('abort', () => blad(opcje.signal?.reason))
        }),
    )
    const log = spiszLog()
    const wynik = await wyslijNaDiscord(payload, 'próba', 'Test')
    expect(wynik).toEqual({ ok: false, powod: 'blad' })
    expect(log()).toContain('brak odpowiedzi w 5 s')
    expect(log()).not.toContain(TOKEN)
  }, 15_000)

  it('treść bez wzmianek: „@everyone” z danych klienta nie pinguje', () => {
    expect(bezWzmianek('@everyone i @here')).not.toMatch(/@everyone|@here/)
    const zamowienie = {
      id: 1,
      numer: 'W-1',
      amount: 1000,
      items: [{ nazwa: '@everyone', quantity: 1 }],
      shippingAddress: { firstName: '@here', city: 'Kraków' },
      platnosc: { dostawca: 'przelew' },
      dostawa: { nazwa: 'Kurier' },
    } as unknown as Order
    expect(wiadomoscONowymZamowieniu(zamowienie, true)).not.toMatch(/@everyone|@here/)
  })
})

describe('wiadomość po zaksięgowaniu wpłaty', () => {
  it('oznaczenie przelewu jako opłaconego wysyła jedną wiadomość z numerem i kwotą', async () => {
    vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    const z = await zamowienieGoscia(payload)
    const fetchSpy = atrapaFetch()
    const wynik = await wykonajPrzejscie(payload, {
      zamowienieId: z.id,
      na: 'oplacone',
      administrator: admin,
    })
    expect(wynik.ok).toBe(true)
    const wywolania = doDiscorda(fetchSpy)
    expect(wywolania).toHaveLength(1)
    const tekst = tresc(wywolania[0]!).content
    expect(tekst).toContain('Wpłata zaksięgowana')
    expect(tekst).toContain(String(z.numer))
  })

  it('błąd Discorda nie cofa opłacenia', async () => {
    vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    const z = await zamowienieGoscia(payload)
    atrapaFetch(async () => {
      throw new Error('sieć leży')
    })
    const wynik = await wykonajPrzejscie(payload, {
      zamowienieId: z.id,
      na: 'oplacone',
      administrator: admin,
    })
    expect(wynik.ok).toBe(true)
    const po = await payload.findByID({ collection: 'orders', id: z.id, overrideAccess: true })
    expect(po.status).toBe('oplacone')
  })
})

describe('wiadomość próbna z panelu', () => {
  it('tylko administrator: gość 401, klient 403', async () => {
    const fetchSpy = atrapaFetch()
    expect((await rest('POST', '/panel/discord/proba')).status).toBe(401)
    expect((await rest('POST', '/panel/discord/proba', { token: tokenKlienta })).status).toBe(403)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('administrator: 200 po przyjęciu przez Discord, 502 po odmowie; adresu nie ma w odpowiedzi', async () => {
    let fetchSpy = atrapaFetch()
    const ok = await rest('POST', '/panel/discord/proba', { token: tokenAdmina })
    expect(ok.status).toBe(200)
    expect(doDiscorda(fetchSpy)).toHaveLength(1)
    expect(tresc(doDiscorda(fetchSpy)[0]!).content).toMatch(/Wiadomość próbna/)
    vi.restoreAllMocks()

    fetchSpy = atrapaFetch(async () => new Response(null, { status: 404 }))
    const odmowa = await rest('POST', '/panel/discord/proba', { token: tokenAdmina })
    expect(odmowa.status).toBe(502)
    expect(JSON.stringify(odmowa.json)).not.toContain(TOKEN)
  })

  it('bez zapisanego adresu: 400 z prośbą o wklejenie adresu', async () => {
    await ustawWebhook(null)
    try {
      const odp = await rest('POST', '/panel/discord/proba', { token: tokenAdmina })
      expect(odp.status).toBe(400)
      expect(String(odp.json.blad)).toMatch(/wklej adres webhooka/i)
    } finally {
      await ustawWebhook(WEBHOOK)
    }
  })
})
