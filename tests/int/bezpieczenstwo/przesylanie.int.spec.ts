// @vitest-environment node
/**
 * Przesyłanie plików (waga MEDIUM): Payload parsuje multipart w pamięci PRZED
 * `access.create`, a trasy plików (`/api/media`, `/api/modele3d`) omijają limit ciała w proxy.
 * Bramka w `src/app/(payload)/api/[...slug]/route.ts` (`zOchronaPrzesylania`) odrzuca multipart na
 * kolekcje z `upload` od kogoś, kto nie jest administratorem, bez czytania ciała; `upload` w
 * `payload.config.ts` ma ciasne limity dla tego, co przejdzie.
 */
import { randomUUID } from 'crypto'
import { NextRequest } from 'next/server'
import { addDataAndFileToRequest, type Payload, type PayloadRequest } from 'payload'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import config from '@/payload.config'
import { REST_PATCH, REST_POST } from '@payloadcms/next/routes'
import * as analizaNext from 'next/dist/build/analysis/get-page-static-info'
import { getMiddlewareRouteMatcher } from 'next/dist/shared/lib/router/utils/middleware-route-matcher'
import { MAKS_GLB_BAJTY } from '@/lib/bezpieczenstwo/pliki'
import { kolekcjeZPlikami, zOchronaPrzesylania } from '@/lib/bezpieczenstwo/przesylanie'
import { config as konfiguracjaProxy } from '@/proxy'
import { payloadTestowy } from '../../helpers/zamowienia'

let payload: Payload
let tokenAdministratora = ''
let tokenKlienta = ''

const ADRES = 'http://localhost:3210'
const MB = 1024 * 1024
/** Obraz PNG 1×1 piksel. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)

async function zalogowany(rola: 'admin' | 'customer'): Promise<string> {
  const email = `przesylanie-${rola}-${randomUUID().slice(0, 8)}@test.local`
  const haslo = `Haslo-${randomUUID()}`
  await payload.create({
    collection: 'users',
    data: { email, password: haslo, roles: [rola] },
    overrideAccess: true,
  })
  const wynik = await payload.login({ collection: 'users', data: { email, password: haslo } })
  return wynik.token ?? ''
}

beforeAll(async () => {
  payload = await payloadTestowy()
  tokenAdministratora = await zalogowany('admin')
  tokenKlienta = await zalogowany('customer')
})

type Parametry = { params: Promise<{ slug: string[] }> }
const parametry = (sciezka: string): Parametry => ({
  params: Promise.resolve({ slug: sciezka.split('/').filter(Boolean) }),
})

/** Żądanie multipart, którego ciało zgłasza każdą próbę odczytu. */
function zadanieSledzone(
  metoda: 'POST' | 'PATCH',
  sciezka: string,
  opcje: { typ?: string; token?: string } = {},
): { zadanie: Request; odczytano: () => boolean } {
  let odczytano = false
  // highWaterMark 0: strumień nie pobiera danych na zapas, `pull` = ktoś naprawdę czyta ciało.
  const strumien = new ReadableStream<Uint8Array>(
    {
      pull(kontroler) {
        odczytano = true
        kontroler.enqueue(new TextEncoder().encode('--x\r\n'))
        kontroler.close()
      },
    },
    { highWaterMark: 0 },
  )
  const naglowki = new Headers({
    'content-type': opcje.typ ?? 'multipart/form-data; boundary=x',
  })
  if (opcje.token) naglowki.set('authorization', `JWT ${opcje.token}`)
  const zadanie = new Request(`${ADRES}/api/${sciezka}`, {
    method: metoda,
    headers: naglowki,
    body: strumien,
    duplex: 'half',
  } as RequestInit)
  return { zadanie, odczytano: () => odczytano || zadanie.bodyUsed }
}

function zSzpiegiem() {
  const obsluga = vi.fn(async () => Response.json({ ok: true }, { status: 200 }))
  return { obsluga, bramka: zOchronaPrzesylania(obsluga, payloadTestowy) }
}

describe('kolekcje z przesyłaniem plików', () => {
  it('lista pochodzi z konfiguracji Payload (kolekcje z `upload`)', () => {
    const zKonfiguracji = payload.config.collections
      .filter((kolekcja) => Boolean(kolekcja.upload))
      .map((kolekcja) => kolekcja.slug)
    expect([...kolekcjeZPlikami(payload)].sort()).toEqual([...zKonfiguracji].sort())
    expect([...kolekcjeZPlikami(payload)].sort()).toEqual(['media', 'modele3d'])
  })

  it('matcher proxy omija multipart dokładnie na tych kolekcjach (literały w src/proxy.ts)', () => {
    const { getMiddlewareMatchers } = analizaNext as unknown as {
      getMiddlewareMatchers: (
        matcher: unknown,
        konfiguracja: unknown,
      ) => Parameters<typeof getMiddlewareRouteMatcher>[0]
    }
    const dopasuj = getMiddlewareRouteMatcher(getMiddlewareMatchers(konfiguracjaProxy.matcher, {}))
    const pasuje = (sciezka: string) =>
      dopasuj(
        sciezka,
        { headers: { 'content-type': 'multipart/form-data; boundary=x' } } as never,
        {},
      )
    const zPlikami = kolekcjeZPlikami(payload)
    for (const { slug } of payload.config.collections) {
      expect(pasuje(`/api/${slug}`), slug).toBe(!zPlikami.has(slug))
      expect(pasuje(`/api/${slug}/1`), slug).toBe(!zPlikami.has(slug))
    }
  })
})

describe('bramka przesyłania (route.ts)', () => {
  it.each([
    ['POST', 'media'],
    ['POST', 'modele3d'],
    ['PATCH', 'media/7'],
    ['PATCH', 'modele3d/2'],
  ] as const)(
    'niezalogowany multipart %s /api/%s: 401 bez czytania ciała',
    async (metoda, sciezka) => {
      const { obsluga, bramka } = zSzpiegiem()
      const { zadanie, odczytano } = zadanieSledzone(metoda, sciezka)
      const odp = await bramka(zadanie, parametry(sciezka))
      expect(odp.status).toBe(401)
      expect(obsluga).not.toHaveBeenCalled()
      expect(odczytano()).toBe(false)
      const tresc = (await odp.json()) as { errors?: { message?: string }[] }
      expect(tresc.errors?.[0]?.message).toBeTruthy()
    },
  )

  it('zalogowany klient (nie administrator): 403 bez czytania ciała', async () => {
    const { obsluga, bramka } = zSzpiegiem()
    const { zadanie, odczytano } = zadanieSledzone('POST', 'media', { token: tokenKlienta })
    const odp = await bramka(zadanie, parametry('media'))
    expect(odp.status).toBe(403)
    expect(obsluga).not.toHaveBeenCalled()
    expect(odczytano()).toBe(false)
  })

  it('podrobiony token: 401', async () => {
    const { obsluga, bramka } = zSzpiegiem()
    const { zadanie } = zadanieSledzone('POST', 'media', { token: 'aaa.bbb.ccc' })
    expect((await bramka(zadanie, parametry('media'))).status).toBe(401)
    expect(obsluga).not.toHaveBeenCalled()
  })

  it('typ „Multipart/Form-Data” (wielkie litery) też wymaga administratora', async () => {
    const { obsluga, bramka } = zSzpiegiem()
    const { zadanie } = zadanieSledzone('POST', 'media', {
      typ: 'Multipart/Form-Data; boundary=x',
    })
    expect((await bramka(zadanie, parametry('media'))).status).toBe(401)
    expect(obsluga).not.toHaveBeenCalled()
  })

  it('administrator przechodzi do Payload', async () => {
    const { obsluga, bramka } = zSzpiegiem()
    const { zadanie } = zadanieSledzone('POST', 'media', { token: tokenAdministratora })
    expect((await bramka(zadanie, parametry('media'))).status).toBe(200)
    expect(obsluga).toHaveBeenCalledTimes(1)
  })

  const zCiasteczkiem = (origin: string) =>
    new NextRequest(`${ADRES}/api/media`, {
      method: 'POST',
      headers: {
        'content-type': 'multipart/form-data; boundary=x',
        cookie: `payload-token=${tokenAdministratora}`,
        origin,
      },
      body: '--x--\r\n',
    })

  it('administrator przez ciasteczko sesji z panelu sklepu (Origin z listy CSRF) przechodzi', async () => {
    const { obsluga, bramka } = zSzpiegiem()
    const originSklepu = payload.config.csrf[0] ?? ADRES
    expect((await bramka(zCiasteczkiem(originSklepu), parametry('media'))).status).toBe(200)
    expect(obsluga).toHaveBeenCalledTimes(1)
  })

  it('ciasteczko administratora z cudzej strony (CSRF): 401', async () => {
    const { obsluga, bramka } = zSzpiegiem()
    const odp = await bramka(zCiasteczkiem('https://obca-strona.example'), parametry('media'))
    expect(odp.status).toBe(401)
    expect(obsluga).not.toHaveBeenCalled()
  })

  it.each([
    [
      'multipart na zwykłą kolekcję (limit w proxy)',
      'products/3',
      'multipart/form-data; boundary=x',
    ],
    [
      'multipart na globalne ustawienia',
      'globals/ustawienia-sklepu',
      'multipart/form-data; boundary=x',
    ],
    ['JSON na trasę plików (limit w proxy)', 'media', 'application/json'],
    ['ścieżka podobna do trasy plików', 'media-podrobione', 'multipart/form-data; boundary=x'],
  ])('bez zmian: %s', async (_opis, sciezka, typ) => {
    const { obsluga, bramka } = zSzpiegiem()
    const { zadanie } = zadanieSledzone('POST', sciezka, { typ })
    expect((await bramka(zadanie, parametry(sciezka))).status).toBe(200)
    expect(obsluga).toHaveBeenCalledTimes(1)
  })
})

describe('bramka na prawdziwych handlerach Payload', () => {
  const post = zOchronaPrzesylania(REST_POST(config), payloadTestowy)
  const patch = zOchronaPrzesylania(REST_PATCH(config), payloadTestowy)

  function formularzZdjecia(): FormData {
    const formularz = new FormData()
    formularz.append('_payload', JSON.stringify({ alt: 'Test przesyłania' }))
    formularz.append(
      'file',
      new Blob([new Uint8Array(PNG)], { type: 'image/png' }),
      `test-przesylanie-${randomUUID().slice(0, 8)}.png`,
    )
    return formularz
  }

  const zadanieFormularza = (sciezka: string, metoda: string, body: FormData, token?: string) =>
    new Request(`${ADRES}/api/${sciezka}`, {
      method: metoda,
      body,
      headers: token ? { authorization: `JWT ${token}` } : {},
    })

  it('niezalogowany nie wgra zdjęcia (401), administrator wgra (201)', async () => {
    const przed = await payload.count({ collection: 'media', overrideAccess: true })
    const odmowa = await post(
      zadanieFormularza('media', 'POST', formularzZdjecia()),
      parametry('media'),
    )
    expect(odmowa.status).toBe(401)
    expect((await payload.count({ collection: 'media', overrideAccess: true })).totalDocs).toBe(
      przed.totalDocs,
    )

    const odp = await post(
      zadanieFormularza('media', 'POST', formularzZdjecia(), tokenAdministratora),
      parametry('media'),
    )
    const tresc = (await odp.json()) as { doc?: { id: number } }
    expect(odp.status).toBe(201)
    expect(tresc.doc?.id).toBeDefined()
    await payload.delete({ collection: 'media', id: tresc.doc!.id, overrideAccess: true })
  })

  it('zapis dokumentu z panelu (multipart z `_payload`) na zwykłej kolekcji działa', async () => {
    const znacznik = randomUUID().slice(0, 6)
    const kategoria = await payload.create({
      collection: 'categories',
      data: { title: `Test przesyłania ${znacznik}`, slug: `test-przesylania-${znacznik}` },
      overrideAccess: true,
    })
    const formularz = new FormData()
    formularz.append('_payload', JSON.stringify({ title: 'Po zapisie z panelu' }))
    const odp = await patch(
      zadanieFormularza(`categories/${kategoria.id}`, 'PATCH', formularz, tokenAdministratora),
      parametry(`categories/${kategoria.id}`),
    )
    expect(odp.status).toBe(200)
    const po = await payload.findByID({ collection: 'categories', id: kategoria.id, depth: 0 })
    expect(po.title).toBe('Po zapisie z panelu')
    await payload.delete({ collection: 'categories', id: kategoria.id, overrideAccess: true })
  })
})

describe('limity multipart w `upload` (payload.config.ts)', () => {
  it('jeden plik do rozmiaru modelu GLB, całe żądanie najwyżej o 1 MB większe, krótki czas', () => {
    const upload = payload.config.upload
    expect(upload.limits?.fileSize).toBe(MAKS_GLB_BAJTY)
    expect(upload.limits?.files).toBe(1)
    expect(upload.limits?.fields).toBeGreaterThanOrEqual(2)
    expect(upload.limits?.fields).toBeLessThanOrEqual(5)
    expect(upload.limits?.fieldSize).toBe(MB)
    expect(upload.requestSizeLimit).toBe(MAKS_GLB_BAJTY + MB)
    expect(upload.uploadTimeout).toBeGreaterThan(0)
    expect(upload.uploadTimeout).toBeLessThanOrEqual(20_000)
  })

  const zadaniePayload = (formularz: FormData): PayloadRequest => {
    const zadanie = new Request(`${ADRES}/api/media`, { method: 'POST', body: formularz })
    return Object.assign(zadanie, { payload }) as unknown as PayloadRequest
  }

  it('dwa pliki w jednym żądaniu: 413', async () => {
    const formularz = new FormData()
    formularz.append('_payload', '{}')
    formularz.append('file', new Blob([new Uint8Array(PNG)]), 'a.png')
    formularz.append('drugi', new Blob([new Uint8Array(PNG)]), 'b.png')
    await expect(addDataAndFileToRequest(zadaniePayload(formularz))).rejects.toMatchObject({
      status: 413,
    })
  })

  it('zbyt wiele pól tekstowych: 413', async () => {
    const formularz = new FormData()
    for (let i = 0; i < 6; i++) formularz.append(`pole${i}`, 'x')
    await expect(addDataAndFileToRequest(zadaniePayload(formularz))).rejects.toMatchObject({
      status: 413,
    })
  })

  it('zwykły zapis panelu (`_payload` + jeden plik) mieści się w limitach', async () => {
    const formularz = new FormData()
    formularz.append('_payload', JSON.stringify({ alt: 'x' }))
    formularz.append('file', new Blob([new Uint8Array(PNG)], { type: 'image/png' }), 'a.png')
    const zadanie = zadaniePayload(formularz)
    await addDataAndFileToRequest(zadanie)
    expect(zadanie.file?.size).toBe(PNG.length)
    expect(zadanie.data).toEqual({ alt: 'x' })
  })
})
