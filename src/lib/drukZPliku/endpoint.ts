/**
 * Endpointy „Druk z Twojego pliku” (świadomy, wąski wyjątek od zasady „multipart tylko od
 * administratora” z `src/lib/bezpieczenstwo/przesylanie.ts`):
 * - `POST /api/druk-z-pliku` — formularz z jednym plikiem STL/3MF od gościa. Proxy go nie obejmuje
 *   (`src/proxy.ts`, tylko ta ścieżka), więc wszystkie granice są tutaj — w kolejności od
 *   najtańszej: ustawienie włączone (inaczej 404), żądanie z witryny sklepu (Origin), typ treści
 *   (415), Content-Length przed czytaniem (411/413), limity prób i dzienny limit zapytań (429),
 *   miejsce w katalogu plików (507, `MAKS_KATALOG_BAJTY`, ostrzeżenie sprzedawcy raz na dobę),
 *   miejsce na czytanie (429), czytanie z limitem bajtów i czasu (`./cialo.ts`), pole-pułapka,
 *   pola (400), plik po zawartości (400/413/415), dopiero potem zapis na dysk i w bazie;
 * - `GET  /api/panel/zapytania-o-druk/:id/plik` — pobranie pliku, tylko administrator;
 * - `POST /api/panel/zapytania-o-druk/:id/wycena` — e-mail z ceną do klienta, tylko administrator.
 */
import type { Endpoint, PayloadRequest } from 'payload'

import {
  KOMUNIKAT_LIMITU,
  adresKlienta,
  cofnijLimit,
  czyWLimicie,
  kluczEmail,
  sprawdzLimit,
  type RegulaLimitu,
} from '@/lib/bezpieczenstwo/limitProb'
import { uruchomPorzadkiOkazjonalnie } from '@/lib/porzadki'
import { BEZ_CACHE, bladPanelu, odpowiedzPanelu, wymagajAdministratora } from '@/panel/dostep'
import { czytajCialo, formularzZBufora, zajmijMiejsce } from './cialo'
import { zapytajCzyPrzyjmuje, zapytajKolory } from './dane'
import { sprawdzPolaZapytania, type BledyZapytania } from './formularz'
import { wyslijAlarmDoSprzedawcy } from '@/lib/zamowienie/poczta'
import {
  czytajPlik,
  oczyscNazwe,
  rozpoznajModel,
  usunPlik,
  zajeteMiejsce,
  zapiszPlik,
} from './plik'
import { potwierdzKlientowi, powiadomSprzedawce, wyslijWycene } from './poczta'
import {
  KOLOR_DOWOLNY,
  MAKS_KATALOG_BAJTY,
  MAKS_ZADANIE_BAJTY,
  POLA_FORMULARZA,
  megabajty,
} from './stale'

const GODZINA = 60 * 60 * 1000
const DOBA = 24 * GODZINA

/** Każde żądanie, które sklep zaczął czytać (także odrzucone potem za zły plik). */
export const REGULA_PROB_IP: RegulaLimitu = { limit: 10, oknoMs: GODZINA }
/** Przyjęte zapytania z jednego adresu. */
export const REGULA_ZAPYTAN_IP: RegulaLimitu = { limit: 3, oknoMs: GODZINA }
/** Przyjęte zapytania na jeden adres e-mail (każde = e-mail z potwierdzeniem). */
export const REGULA_ZAPYTAN_EMAIL: RegulaLimitu = { limit: 3, oknoMs: DOBA }
/** Wszystkie zapytania w sklepie z ostatniej doby (z bazy — przeżywa restart i kilka instancji). */
export const MAKS_ZAPYTAN_DZIENNIE = 30

// Liczniki w module limitów prób; rodzaj „zamowienie” tylko jako przestrzeń nazw, reguły są własne.
const proba = (ip: string) => `druk-z-pliku-proba:${ip}`
const zIp = (ip: string) => `druk-z-pliku:${ip}`
const zEmail = (email: string) => `druk-z-pliku-email:${email}`

type Odpowiedz =
  | { rodzaj: 'przyjete'; komunikat: string }
  | { rodzaj: 'bledy'; komunikat: string; bledy: BledyZapytania }
  | { rodzaj: 'blad'; komunikat: string; status: number }

const odpowiedz = (tresc: Odpowiedz, status: number, naglowki: HeadersInit = {}) =>
  Response.json(tresc, { status, headers: { ...BEZ_CACHE, ...naglowki } })

const blad = (status: number, komunikat: string, naglowki: HeadersInit = {}) =>
  odpowiedz({ rodzaj: 'blad', komunikat, status }, status, naglowki)

const zaDuzo = (ponowZaS: number) =>
  blad(429, KOMUNIKAT_LIMITU, { 'Retry-After': String(ponowZaS) })

const PRZYJETE =
  'Dziękujemy! Zapytanie dotarło. Potwierdzenie wysłaliśmy e-mailem, a z ceną odpiszemy wkrótce.'

/** Formularz z witryny sklepu: Origin z listy CSRF albo (bez Origin) `Sec-Fetch-Site: same-origin`. */
function czyZWitryny(req: PayloadRequest): boolean {
  const origin = req.headers.get('origin')
  if (origin) return req.payload.config.csrf.includes(origin)
  return req.headers.get('sec-fetch-site') === 'same-origin'
}

/** Kontrole przed przeczytaniem choćby bajtu ciała. `null` = można czytać. */
async function kontroleWstepne(req: PayloadRequest, ip: string): Promise<Response | null> {
  if (!(await zapytajCzyPrzyjmuje(req.payload)))
    return blad(404, 'Nie przyjmujemy teraz zapytań przez formularz.')
  if (!czyZWitryny(req)) return blad(403, 'Wyślij formularz ze strony sklepu.')
  const typ = req.headers.get('content-type') ?? ''
  if (!/^multipart\/form-data;\s*boundary=/i.test(typ))
    return blad(415, 'Nieprawidłowy format formularza.')
  const dlugosc = req.headers.get('content-length')
  if (dlugosc === null) return blad(411, 'Brak długości treści żądania.')
  if (!/^\d{1,12}$/.test(dlugosc)) return blad(400, 'Nieprawidłowa długość treści.')
  if (Number(dlugosc) > MAKS_ZADANIE_BAJTY) return blad(413, 'Plik jest za duży. Limit to 20 MB.')

  const zIpTeraz = czyWLimicie('zamowienie', zIp(ip), Date.now(), REGULA_ZAPYTAN_IP)
  if (!zIpTeraz.dozwolone) return zaDuzo(zIpTeraz.ponowZaS)
  const proby = sprawdzLimit('zamowienie', proba(ip), Date.now(), REGULA_PROB_IP)
  if (!proby.dozwolone) return zaDuzo(proby.ponowZaS)
  const { totalDocs } = await req.payload.count({
    collection: 'zapytania-o-druk',
    where: { createdAt: { greater_than_equal: new Date(Date.now() - DOBA).toISOString() } },
    overrideAccess: true,
  })
  if (totalDocs >= MAKS_ZAPYTAN_DZIENNIE) {
    req.payload.logger.warn({
      msg: `Zapytania o druk: osiągnięto limit ${MAKS_ZAPYTAN_DZIENNIE} na dobę.`,
    })
    return blad(
      429,
      'Dziś przyjęliśmy już wszystkie zapytania. Spróbuj jutro albo napisz e-mail.',
      {
        'Retry-After': String(60 * 60),
      },
    )
  }
  return sprawdzMiejsce(req, Number(dlugosc))
}

/** Ostatnie ostrzeżenie o pełnym katalogu (w procesie): najwyżej jedno na dobę. */
let ostatniAlarmMiejsca = 0

export function wyzerujAlarmMiejsca(): void {
  ostatniAlarmMiejsca = 0
}

const PELNY_KATALOG =
  'Chwilowo nie przyjmujemy plików przez formularz. Wyślij model e-mailem albo spróbuj za kilka dni.'

/** Odmowa, gdy pliki zapytań zajęłyby więcej niż `MAKS_KATALOG_BAJTY`; `null` = jest miejsce. */
async function sprawdzMiejsce(req: PayloadRequest, dlugosc: number): Promise<Response | null> {
  const zajete = await zajeteMiejsce()
  if (zajete + dlugosc <= MAKS_KATALOG_BAJTY) return null
  req.payload.logger.warn({
    msg: `Zapytania o druk: pliki zajmują ${megabajty(zajete)} (granica ${megabajty(MAKS_KATALOG_BAJTY)}) — formularz odmawia.`,
  })
  if (Date.now() - ostatniAlarmMiejsca >= DOBA) {
    ostatniAlarmMiejsca = Date.now()
    await wyslijAlarmDoSprzedawcy(req.payload, 'Formularz druku z pliku wstrzymany – brak miejsca', [
      `Pliki z zapytań o druk zajmują ${megabajty(zajete)}, a granica to ${megabajty(MAKS_KATALOG_BAJTY)}.`,
      'Do czasu zwolnienia miejsca formularz „Druk z Twojego pliku” odmawia klientom i prosi o e-mail.',
      '',
      'Zwolnij miejsce: w menu Sprzedaż → Zapytania o druk usuń zamknięte, odrzucone albo stare zapytania',
      '(razem z nimi znikają pliki). Porządki robią to same po 30 i 90 dniach.',
      '',
      'Kolejne ostrzeżenie wyślemy najwcześniej za dobę, jeśli miejsca nadal nie będzie.',
    ])
  }
  return blad(507, PELNY_KATALOG)
}

const tekstPola = (dane: FormData, nazwa: string): string | undefined => {
  const wartosc = dane.get(nazwa)
  return typeof wartosc === 'string' ? wartosc : undefined
}

/** Pola i plik z formularza. Zwraca gotową odpowiedź przy każdym błędzie. */
async function sprawdzFormularz(req: PayloadRequest, dane: FormData) {
  const kolory = await zapytajKolory(req.payload)
  const pola = sprawdzPolaZapytania(
    {
      kolor: tekstPola(dane, POLA_FORMULARZA.kolor),
      ilosc: tekstPola(dane, POLA_FORMULARZA.ilosc),
      uwagi: tekstPola(dane, POLA_FORMULARZA.uwagi),
      imie: tekstPola(dane, POLA_FORMULARZA.imie),
      email: tekstPola(dane, POLA_FORMULARZA.email),
      zgoda: tekstPola(dane, POLA_FORMULARZA.zgoda),
    },
    kolory.map((k) => k.id),
  )
  const pliki = [...dane.values()].filter((w): w is File => typeof w !== 'string')
  const plik = dane.get(POLA_FORMULARZA.plik)
  if (pliki.length > 1) return { odpowiedz: blad(400, 'Wyślij jeden plik.') }
  if (!plik || typeof plik === 'string' || plik.size === 0) {
    const bledy = { plik: 'Wybierz plik STL lub 3MF.', ...(pola.ok ? {} : pola.bledy) }
    return {
      odpowiedz: odpowiedz({ rodzaj: 'bledy', komunikat: 'Popraw zaznaczone pola.', bledy }, 400),
    }
  }
  if (!pola.ok) {
    return {
      odpowiedz: odpowiedz(
        { rodzaj: 'bledy', komunikat: 'Popraw zaznaczone pola.', bledy: pola.bledy },
        400,
      ),
    }
  }
  const tresc = Buffer.from(await plik.arrayBuffer())
  const model = rozpoznajModel(tresc, plik.name)
  if (!model.ok) {
    return {
      odpowiedz: odpowiedz(
        { rodzaj: 'bledy', komunikat: model.komunikat, bledy: { plik: model.komunikat } },
        model.status,
      ),
    }
  }
  const kolor =
    pola.dane.kolor === KOLOR_DOWOLNY
      ? 'Bez znaczenia — doradźcie'
      : (kolory.find((k) => k.id === pola.dane.kolor)?.nazwa ?? pola.dane.kolor)
  return { dane: { ...pola.dane, kolor }, plik: { tresc, nazwa: plik.name, rodzaj: model.rodzaj } }
}

/** Rezerwuje miejsce w limitach przyjętych zapytań; `null` przy przekroczeniu (nic nie zostaje policzone). */
function zarezerwujLimity(
  ip: string,
  email: string,
): { zwolnij: () => void } | { ponowZaS: number } {
  const naIp = sprawdzLimit('zamowienie', zIp(ip), Date.now(), REGULA_ZAPYTAN_IP)
  const naEmail = sprawdzLimit(
    'zamowienie',
    zEmail(kluczEmail(email)),
    Date.now(),
    REGULA_ZAPYTAN_EMAIL,
  )
  const zwolnij = () => {
    cofnijLimit('zamowienie', zIp(ip))
    cofnijLimit('zamowienie', zEmail(kluczEmail(email)))
  }
  if (naIp.dozwolone && naEmail.dozwolone) return { zwolnij }
  zwolnij()
  return { ponowZaS: Math.max(naIp.ponowZaS, naEmail.ponowZaS) }
}

async function zapiszZapytanie(
  req: PayloadRequest,
  sprawdzony: Exclude<Awaited<ReturnType<typeof sprawdzFormularz>>, { odpowiedz: Response }>,
) {
  const { dane, plik } = sprawdzony
  const naDysku = await zapiszPlik(plik.tresc, plik.rodzaj)
  try {
    return await req.payload.create({
      collection: 'zapytania-o-druk',
      data: {
        ...dane,
        stan: 'nowe',
        zgodaO: new Date().toISOString(),
        plik: {
          nazwa: oczyscNazwe(plik.nazwa),
          rozmiar: plik.tresc.length,
          rodzaj: plik.rodzaj,
          naDysku,
        },
      },
      overrideAccess: true,
      depth: 0,
    })
  } catch (e) {
    await usunPlik(naDysku).catch(() => false)
    throw e
  }
}

export async function obsluzZapytanieODruk(req: PayloadRequest): Promise<Response> {
  const ip = adresKlienta(req.headers)
  const odmowa = await kontroleWstepne(req, ip)
  if (odmowa) return odmowa

  const zwolnijMiejsce = zajmijMiejsce(ip)
  if (!zwolnijMiejsce) {
    return blad(429, 'Przyjmujemy teraz inne pliki. Spróbuj ponownie za minutę.', {
      'Retry-After': '60',
    })
  }
  try {
    const cialo = await czytajCialo(req as unknown as Request)
    if (!cialo.ok) return blad(cialo.status, cialo.komunikat)
    const dane = await formularzZBufora(cialo.bufor, req.headers.get('content-type') ?? '')
    if (!dane) return blad(400, 'Nieprawidłowe dane formularza. Odśwież stronę i spróbuj ponownie.')
    // Pole-pułapka: wypełnia je tylko bot. Odpowiedź jak po sukcesie, bez zapisu i bez e-maili.
    if (tekstPola(dane, POLA_FORMULARZA.pulapka)?.trim()) {
      return odpowiedz({ rodzaj: 'przyjete', komunikat: PRZYJETE }, 201)
    }
    const sprawdzony = await sprawdzFormularz(req, dane)
    if ('odpowiedz' in sprawdzony && sprawdzony.odpowiedz) return sprawdzony.odpowiedz
    const gotowy = sprawdzony as Exclude<typeof sprawdzony, { odpowiedz: Response }>

    const rezerwacja = zarezerwujLimity(ip, gotowy.dane.email)
    if ('ponowZaS' in rezerwacja) return zaDuzo(rezerwacja.ponowZaS)
    let zapytanie
    try {
      zapytanie = await zapiszZapytanie(req, gotowy)
    } catch (e) {
      rezerwacja.zwolnij()
      req.payload.logger.error({ err: e, msg: 'Zapytanie o druk: nie udało się zapisać.' })
      return blad(500, 'Nie udało się wysłać zapytania. Spróbuj ponownie za chwilę.')
    }
    await powiadomSprzedawce(req.payload, zapytanie)
    await potwierdzKlientowi(req.payload, zapytanie)
    uruchomPorzadkiOkazjonalnie(req.payload)
    return odpowiedz({ rodzaj: 'przyjete', komunikat: PRZYJETE }, 201)
  } finally {
    zwolnijMiejsce()
  }
}

const WZOR_ID_LICZBOWEGO = /^\d{1,15}$/
const WZOR_ID = /^[A-Za-z0-9-]{1,64}$/

async function zapytanieDlaAdministratora(req: PayloadRequest) {
  const administrator = wymagajAdministratora(req)
  if (administrator instanceof Response) return { odpowiedz: administrator }
  const id = String(req.routeParams?.id ?? '')
  const wzor = req.payload.db.defaultIDType === 'number' ? WZOR_ID_LICZBOWEGO : WZOR_ID
  if (!wzor.test(id)) return { odpowiedz: bladPanelu(404, 'Nie ma takiego zapytania.') }
  const zapytanie = await req.payload.findByID({
    collection: 'zapytania-o-druk',
    id,
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
  })
  if (!zapytanie) return { odpowiedz: bladPanelu(404, 'Nie ma takiego zapytania.') }
  return { zapytanie }
}

/** Nazwa pliku do nagłówka: ASCII w `filename`, pełna (oczyszczona) w `filename*`. */
function naglowekZalacznika(id: number | string, rodzaj: string, nazwa: string | null | undefined) {
  const zapasowa = `zapytanie-${String(id).replace(/[^A-Za-z0-9-]/g, '')}.${rodzaj}`
  const pelna = nazwa ? oczyscNazwe(nazwa) : zapasowa
  return `attachment; filename="${zapasowa}"; filename*=UTF-8''${encodeURIComponent(pelna)}`
}

export async function obsluzPobraniePliku(req: PayloadRequest): Promise<Response> {
  const wynik = await zapytanieDlaAdministratora(req)
  if ('odpowiedz' in wynik) return wynik.odpowiedz as Response
  const { zapytanie } = wynik
  const naDysku = zapytanie.plik?.naDysku
  const tresc = typeof naDysku === 'string' ? await czytajPlik(naDysku) : null
  if (!tresc) return bladPanelu(404, 'Pliku tego zapytania nie ma już na serwerze.')
  return new Response(new Uint8Array(tresc.buffer, tresc.byteOffset, tresc.byteLength), {
    status: 200,
    headers: {
      ...BEZ_CACHE,
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': naglowekZalacznika(
        zapytanie.id,
        zapytanie.plik?.rodzaj ?? 'bin',
        zapytanie.plik?.nazwa,
      ),
      'Content-Length': String(tresc.byteLength),
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  })
}

export async function obsluzWyslanieWyceny(req: PayloadRequest): Promise<Response> {
  const wynik = await zapytanieDlaAdministratora(req)
  if ('odpowiedz' in wynik) return wynik.odpowiedz as Response
  const { zapytanie } = wynik
  if (!zapytanie.cenaGrosze || zapytanie.cenaGrosze <= 0) {
    return bladPanelu(400, 'Wpisz cenę za całość i zapisz zapytanie, zanim wyślesz wycenę.')
  }
  if (zapytanie.stan === 'odrzucone' || zapytanie.stan === 'zamkniete') {
    return bladPanelu(400, 'To zapytanie jest zamknięte albo odrzucone — wyceny nie wysyłamy.')
  }
  const wyslano = await wyslijWycene(req.payload, zapytanie)
  if (!wyslano)
    return bladPanelu(
      502,
      'Poczta nie przyjęła wiadomości. Sprawdź ustawienia poczty i spróbuj ponownie.',
    )
  const teraz = new Date().toISOString()
  await req.payload.update({
    collection: 'zapytania-o-druk',
    id: zapytanie.id,
    data: { stan: 'wycenione', wycenaWyslanaO: teraz },
    overrideAccess: true,
    depth: 0,
  })
  return odpowiedzPanelu({ wyslano: true, wycenaWyslanaO: teraz })
}

export const endpointyDrukuZPliku: Endpoint[] = [
  { path: '/druk-z-pliku', method: 'post', handler: obsluzZapytanieODruk },
  { path: '/panel/zapytania-o-druk/:id/plik', method: 'get', handler: obsluzPobraniePliku },
  { path: '/panel/zapytania-o-druk/:id/wycena', method: 'post', handler: obsluzWyslanieWyceny },
]
