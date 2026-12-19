// @vitest-environment node
/**
 * Konta po audycie: polityka haseł (A-05), ochrona logowania bez blokady konta (A-10), rejestracja
 * bez zdradzania istnienia konta (A-12), obecne hasło przy zmianie e-maila lub hasła (A-13),
 * link resetu hasła z adresu sklepu (A-20).
 */
import { randomUUID } from 'crypto'
import type { Payload } from 'payload'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { emailResetuHasla } from '@/collections/Users/resetHasla'
import { KOMUNIKAT_REJESTRACJI } from '@/collections/Users/hooks/hasloIKonto'
import { LIMITY, sprawdzLimit, wyczyscLimity } from '@/lib/bezpieczenstwo/limitProb'
import { bladHasla } from '@/lib/bezpieczenstwo/hasla'
import { adresSklepu } from '@/lib/bezpieczenstwo/srodowisko.mjs'
import { rest, zalogujRest } from '../../helpers/rest'
import { payloadTestowy } from '../../helpers/zamowienia'

let payload: Payload
let licznikIp = 0
const noweIp = () => `198.51.100.${++licznikIp}`
const tekstOdpowiedzi = (json: unknown) => JSON.stringify(json)

async function klientZHaslem(haslo = `Mocne-${randomUUID()}`) {
  const email = `konto-${randomUUID().slice(0, 8)}@test.local`
  const user = await payload.create({
    collection: 'users',
    data: { email, password: haslo, roles: ['customer'] },
    overrideAccess: true,
  })
  return { user, email, haslo }
}

beforeAll(async () => {
  payload = await payloadTestowy()
})

beforeEach(() => {
  wyczyscLimity()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('A-05 polityka haseł', () => {
  it('odrzuca krótkie, popularne i równe e-mailowi; przyjmuje długie', () => {
    expect(bladHasla('krotkie1', 'a@b.pl')).toMatch(/10 znaków/)
    expect(bladHasla('qwertyuiop', 'a@b.pl')).toMatch(/popularne/)
    expect(bladHasla('perun.kowalski@poczta.pl', 'perun.kowalski@poczta.pl')).not.toBeNull()
    expect(bladHasla('zielony-kubek-na-oknie', 'a@b.pl')).toBeNull()
  })

  it('rejestracja przez REST ze słabym hasłem: 400 z komunikatem po polsku', async () => {
    const email = `slabe-${randomUUID().slice(0, 8)}@test.local`
    for (const haslo of ['abc12', 'qwertyuiop', email]) {
      const odp = await rest('POST', '/users', {
        body: { email, password: haslo },
        naglowki: { 'x-forwarded-for': noweIp() },
      })
      expect(odp.status).toBe(400)
      expect(tekstOdpowiedzi(odp.json)).toMatch(/hasło|Hasło/)
    }
  })

  it('obowiązuje też lokalne API (seed, administrator) i reset hasła', async () => {
    await expect(
      payload.create({
        collection: 'users',
        data: {
          email: `lok-${randomUUID().slice(0, 6)}@test.local`,
          password: 'admin',
          roles: ['admin'],
        },
        overrideAccess: true,
      }),
    ).rejects.toThrow()

    const { email } = await klientZHaslem()
    const token = await payload.forgotPassword({
      collection: 'users',
      data: { email },
      disableEmail: true,
    })
    const odp = await rest('POST', '/users/reset-password', {
      body: { token, password: 'krotkie' },
      naglowki: { 'x-forwarded-for': noweIp() },
    })
    expect(odp.status).toBe(400)
  })
})

describe('A-10 logowanie bez trwałej blokady konta', () => {
  it('obcy z jednego adresu blokuje tylko siebie; właściciel z innego adresu się loguje', async () => {
    const { email, haslo } = await klientZHaslem()
    const obcy = noweIp()
    const statusy: number[] = []
    for (let i = 0; i <= LIMITY.logowanieKontoIp.limit; i++) {
      const odp = await rest('POST', '/users/login', {
        body: { email, password: 'zle-haslo-123' },
        naglowki: { 'x-forwarded-for': obcy },
      })
      statusy.push(odp.status)
    }
    expect(statusy.slice(0, -1).every((s) => s === 401)).toBe(true)
    expect(statusy.at(-1)).toBe(429)
    // Bez komunikatu „konto zablokowane” i bez blokady dla właściciela.
    await expect(zalogujRest(email, haslo, noweIp())).resolves.toEqual(expect.any(String))
  })

  it('ta sama odmowa (429) dla konta istniejącego i nieistniejącego', async () => {
    const { email } = await klientZHaslem()
    const brak = `nie-ma-${randomUUID().slice(0, 8)}@test.local`
    // Odpowiedź 429 podaje `ponowZaS` liczone od `Date.now()`. Bez zamrożonego zegara oba konta
    // dostawały czas różny o sekundę, gdy między nimi minęła pełna sekunda (wolny przebieg: 899 s
    // zamiast 900 s). Zegar stoi, więc porównanie całych odpowiedzi nadal łapie każdą różnicę
    // zdradzającą istnienie konta — także w czasie blokady.
    const zamrozonyCzas = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(zamrozonyCzas)
    const wynik = async (adres: string) => {
      const ip = noweIp()
      let ostatnia = { status: 0, json: {} as Record<string, unknown> }
      for (let i = 0; i <= LIMITY.logowanieKontoIp.limit; i++) {
        ostatnia = await rest('POST', '/users/login', {
          body: { email: adres, password: 'zle-haslo-123' },
          naglowki: { 'x-forwarded-for': ip },
        })
      }
      return ostatnia
    }
    const a = await wynik(email)
    const b = await wynik(brak)
    expect(a.status).toBe(429)
    expect(b.status).toBe(429)
    expect(tekstOdpowiedzi(a.json)).toBe(tekstOdpowiedzi(b.json))
  })

  it('seria prób na jedno konto z wielu adresów: spowolnienie i jeden e-mail do właściciela', async () => {
    const { email } = await klientZHaslem()
    const wyslij = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    for (let i = 0; i < LIMITY.logowanieKonto.limit; i++) sprawdzLimit('logowanieKonto', email)

    const start = Date.now()
    const odp = await rest('POST', '/users/login', {
      body: { email, password: 'zle-haslo-123' },
      naglowki: { 'x-forwarded-for': noweIp() },
    })
    expect(odp.status).toBe(401)
    expect(Date.now() - start).toBeGreaterThanOrEqual(2_500)
    await vi.waitFor(() =>
      expect(wyslij).toHaveBeenCalledWith(expect.objectContaining({ to: email })),
    )

    wyslij.mockClear()
    await rest('POST', '/users/login', {
      body: { email, password: 'zle-haslo-123' },
      naglowki: { 'x-forwarded-for': noweIp() },
    })
    await new Promise((ok) => setTimeout(ok, 200))
    expect(wyslij).not.toHaveBeenCalled()
  })
})

describe('A-12 rejestracja nie zdradza, czy konto istnieje', () => {
  it('zajęty adres: ogólny komunikat bez słowa o istniejącym koncie', async () => {
    const { email } = await klientZHaslem()
    const odp = await rest('POST', '/users', {
      body: { email, password: `Inne-${randomUUID()}` },
      naglowki: { 'x-forwarded-for': noweIp() },
    })
    expect(odp.status).toBe(400)
    const tekst = tekstOdpowiedzi(odp.json)
    expect(tekst).toContain(KOMUNIKAT_REJESTRACJI)
    expect(tekst).not.toMatch(/already|registered|unique|istnieje/i)
  })
})

describe('A-13 zmiana e-maila lub hasła wymaga obecnego hasła', () => {
  it('bez hasła i ze złym: 400; z poprawnym: zmiana działa; inne pola bez hasła', async () => {
    const { user, email, haslo } = await klientZHaslem()
    const token = await zalogujRest(email, haslo, noweIp())
    const nowe = `Nowe-${randomUUID()}`
    const patch = (body: Record<string, unknown>) =>
      rest('PATCH', `/users/${user.id}`, { body, token, naglowki: { 'x-forwarded-for': noweIp() } })

    expect((await patch({ password: nowe })).status).toBe(400)
    expect((await patch({ email: `inny-${randomUUID().slice(0, 6)}@test.local` })).status).toBe(400)
    const zle = await patch({ password: nowe, obecneHaslo: 'nie-to-haslo-123' })
    expect(zle.status).toBe(400)
    expect(tekstOdpowiedzi(zle.json)).toMatch(/Obecne hasło/)

    expect((await patch({ name: 'Bez hasła' })).status).toBe(200)
    expect((await patch({ password: nowe, obecneHaslo: haslo })).status).toBe(200)
    await expect(zalogujRest(email, nowe, noweIp())).resolves.toEqual(expect.any(String))
  })
})

describe('A-20 link resetu hasła', () => {
  it('bezwzględny, z adresu sklepu: klient → /reset-hasla/, administrator → /admin/reset/', () => {
    const klient = emailResetuHasla.generateEmailHTML({
      token: 'abc',
      user: { roles: ['customer'] },
    })
    const admin = emailResetuHasla.generateEmailHTML({ token: 'abc', user: { roles: ['admin'] } })
    expect(klient).toContain(`${adresSklepu()}/reset-hasla/abc`)
    expect(admin).toContain(`${adresSklepu()}/admin/reset/abc`)
    expect(emailResetuHasla.generateEmailSubject()).toMatch(/Ustaw nowe hasło/)
  })

  it('POST /api/users/forgot-password wysyła polski e-mail z linkiem witryny', async () => {
    const { email } = await klientZHaslem()
    // forgotPassword Payload wysyła bezpośrednio przez adapter poczty (payload.email).
    const wyslij = vi.spyOn(payload.email, 'sendEmail').mockResolvedValue(undefined)
    const odp = await rest('POST', '/users/forgot-password', {
      body: { email },
      naglowki: { 'x-forwarded-for': noweIp() },
    })
    expect(odp.status).toBe(200)
    const wiadomosc = wyslij.mock.calls[0]?.[0] as { html?: string; to?: string } | undefined
    expect(wiadomosc?.to).toBe(email)
    expect(wiadomosc?.html).toContain(`${adresSklepu()}/reset-hasla/`)
    expect(wiadomosc?.html).toMatch(/Ustaw nowe hasło/)
  })
})
