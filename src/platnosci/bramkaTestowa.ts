/**
 * Udawana bramka dostawcy `testowy` (tylko poza produkcją; w produkcji oba endpointy zwracają 404).
 * - `GET  /api/platnosci/testowy/bramka?platnosc=<id>` — prosta strona z kwotą i przyciskami;
 * - `POST /api/platnosci/testowy/zaplac` — „bramka” wysyła do sklepu webhook podpisany HMAC
 *   i przekierowuje klienta na stronę potwierdzenia zamówienia.
 */
import type { Endpoint, Payload, PayloadRequest } from 'payload'

import { formatujCene } from '@/lib/sklep/waluta'
import { endpointPonownejPlatnosci } from '@/lib/zamowienie/endpoint'
import { adresPotwierdzenia } from '@/lib/zamowienie/poczta'
import type { Order, Transaction } from '@/payload-types'
import { getServerSideURL } from '@/utilities/getURL'
import { znajdzDostawce } from './rejestr'
import { NAGLOWEK_PODPISU_TESTOWEGO, podpisaneZdarzenieTestowe } from './testowy'
import { obsluzWebhook } from './webhook'

const nieZnaleziono = () => Response.json({ blad: 'Nie znaleziono.' }, { status: 404 })
const dostepny = () => znajdzDostawce('testowy') !== null

const html = (tekst: string) => tekst.replace(/[&<>"']/g, (z) => `&#${z.charCodeAt(0)};`)

async function transakcjaTestowa(
  payload: Payload,
  idPlatnosci: string,
): Promise<{ transakcja: Transaction; zamowienie: Order } | null> {
  if (!/^test_[0-9a-f-]{36}$/.test(idPlatnosci)) return null
  const wynik = await payload.find({
    collection: 'transactions',
    where: { and: [{ idPlatnosci: { equals: idPlatnosci } }, { dostawca: { equals: 'testowy' } }] },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const transakcja = wynik.docs[0]
  const idZamowienia =
    typeof transakcja?.order === 'object' ? transakcja.order?.id : transakcja?.order
  if (!transakcja || idZamowienia == null) return null
  const zamowienie = await payload.findByID({
    collection: 'orders',
    id: idZamowienia,
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
  })
  return zamowienie ? { transakcja, zamowienie } : null
}

/**
 * Wygląd bramki: barwy i promienie przepisane z `src/app/(app)/tokeny.css` (strona stoi poza
 * aplikacją Next, więc zmiennych sklepu tu nie ma). Ramka ostrzeżenia w tuszu, bez drugiego
 * koloru akcentu; przycisk „Zapłać” w akcencie jak „Zamawiam i płacę”. Motyw nocny według
 * ustawień systemu. Wszystko inline, bo CSP pozwala tylko na style inline i z `self`.
 */
const STYL_BRAMKI = [
  ':root{--tlo:#F3F1EA;--powierzchnia:#FFFFFF;--tusz:#17181C;--cichy:#5F626A;--linia:#D9D5C8;--akcent:#FF5B24;--na-akcencie:#17181C;--obrys:#85837A;color-scheme:light dark}',
  '@media (prefers-color-scheme:dark){:root{--tlo:#0B0E14;--powierzchnia:#11151D;--tusz:#F1F2F4;--cichy:#9BA3B1;--linia:#252C39;--akcent:#FFC421;--obrys:#7A8190}}',
  '*{box-sizing:border-box}',
  'body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px 16px;background:var(--tlo);color:var(--tusz);font:16px/1.5 system-ui,sans-serif}',
  '.karta{width:min(100%,30rem);padding:32px;border:1px solid var(--linia);border-radius:20px;background:var(--powierzchnia)}',
  'h1{margin:0 0 16px;font-size:28px;line-height:1.1;letter-spacing:-0.02em}',
  '.uw{margin:0 0 24px;padding:12px 16px;border:2px solid var(--tusz);border-radius:12px;font-weight:600}',
  '.dane{margin:0 0 24px;color:var(--cichy)}',
  '.dane strong{color:var(--tusz)}',
  '.kwota{font-size:20px}',
  '.akcje{display:flex;flex-wrap:wrap;gap:12px}',
  'form{margin:0}',
  'button{min-height:48px;padding:0 24px;border-radius:999px;font:600 16px/1 system-ui,sans-serif;cursor:pointer}',
  '.glowny{border:0;background:var(--akcent);color:var(--na-akcencie)}',
  '.drugi{border:1px solid var(--obrys);background:none;color:var(--tusz)}',
  'button:focus-visible,a:focus-visible{outline:2px solid var(--tusz);outline-offset:3px}',
  '.powrot{margin:20px 0 0}',
  'a{display:inline-flex;align-items:center;min-height:44px;color:var(--tusz);text-underline-offset:4px}',
  '@media (max-width:479px){.karta{padding:20px}.akcje form,.akcje button{width:100%}}',
].join('')

function stronaBramki(idPlatnosci: string, zamowienie: Order, transakcja: Transaction): string {
  const kwota = html(formatujCene(transakcja.amount ?? 0))
  const id = html(idPlatnosci)
  // Jak „Wróć” u prawdziwego operatora (cancel_url w Stripe): powrót bez płacenia, sesja zostaje otwarta.
  const potwierdzenie = `${getServerSideURL()}${adresPotwierdzenia(zamowienie)}`
  const powrot = html(`${potwierdzenie}${potwierdzenie.includes('?') ? '&' : '?'}anulowano=1`)
  const przycisk = (wynik: string, tekst: string, klasa: string) =>
    `<form method="post" action="/api/platnosci/testowy/zaplac"><input type="hidden" name="platnosc" value="${id}"><input type="hidden" name="wynik" value="${wynik}"><button class="${klasa}" type="submit">${tekst}</button></form>`
  // Pusta ikona karty (data:, dozwolone w CSP): bez niej przeglądarka pyta o /favicon.ico i dostaje 404.
  return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><link rel="icon" href="data:,"><title>Bramka testowa</title>
<style>${STYL_BRAMKI}</style></head>
<body><main class="karta"><h1>Bramka testowa</h1><p class="uw">To nie jest prawdziwa płatność. Ta strona działa tylko poza produkcją.</p>
<p class="dane">Zamówienie <strong>${html(zamowienie.numer ?? '')}</strong><br>Kwota: <strong class="kwota">${kwota}</strong></p>
${transakcja.status === 'pending' ? `<div class="akcje">${przycisk('oplacona', 'Zapłać', 'glowny')}${przycisk('nieudana', 'Odrzuć płatność', 'drugi')}</div><p class="powrot"><a href="${powrot}">Wróć do sklepu bez płacenia</a></p>` : '<p>Ta płatność została już rozliczona.</p>'}
</main></body></html>`
}

export const endpointBramkiTestowej: Endpoint = {
  path: '/platnosci/testowy/bramka',
  method: 'get',
  handler: async (req: PayloadRequest) => {
    if (!dostepny()) return nieZnaleziono()
    const idPlatnosci = String(req.searchParams?.get('platnosc') ?? '')
    const dane = await transakcjaTestowa(req.payload, idPlatnosci)
    if (!dane) return nieZnaleziono()
    return new Response(stronaBramki(idPlatnosci, dane.zamowienie, dane.transakcja), {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    })
  },
}

/** Wysyła podpisany webhook HTTP do sklepu; gdy adres sklepu jest nieosiągalny — obsługuje go w procesie. */
async function wyslijWebhook(payload: Payload, cialo: string, naglowek: string): Promise<number> {
  const naglowki = new Headers({
    'Content-Type': 'application/json',
    [NAGLOWEK_PODPISU_TESTOWEGO]: naglowek,
  })
  try {
    const odp = await fetch(`${getServerSideURL()}/api/platnosci/testowy/webhook`, {
      method: 'POST',
      headers: naglowki,
      body: cialo,
    })
    return odp.status
  } catch (e) {
    payload.logger.warn({
      err: e,
      msg: 'Bramka testowa: webhook HTTP nieosiągalny, obsługa w procesie.',
    })
    return (await obsluzWebhook(payload, 'testowy', cialo, naglowki)).status
  }
}

export const endpointZaplatyTestowej: Endpoint = {
  path: '/platnosci/testowy/zaplac',
  method: 'post',
  handler: async (req: PayloadRequest) => {
    if (!dostepny()) return nieZnaleziono()
    const formularz = new URLSearchParams(req.text ? await req.text() : '')
    const idPlatnosci = formularz.get('platnosc') ?? ''
    const dane = await transakcjaTestowa(req.payload, idPlatnosci)
    if (!dane) return nieZnaleziono()
    const { cialo, naglowek } = podpisaneZdarzenieTestowe({
      typ: formularz.get('wynik') === 'nieudana' ? 'platnosc.nieudana' : 'platnosc.oplacona',
      idPlatnosci,
      kwotaGrosze: dane.transakcja.amount ?? 0,
      waluta: dane.transakcja.currency ?? 'PLN',
    })
    const status = await wyslijWebhook(req.payload, cialo, naglowek)
    if (status !== 200) {
      req.payload.logger.error({ msg: `Bramka testowa: sklep odrzucił webhook (HTTP ${status}).` })
    }
    return new Response(null, {
      status: 303,
      headers: { Location: `${getServerSideURL()}${adresPotwierdzenia(dane.zamowienie)}` },
    })
  },
}

/**
 * Endpointy płatności rejestrowane w `payload.config.ts`: udawana bramka (tylko poza produkcją, sama
 * odpowiada 404) i „Zapłać teraz” (`POST /api/zamowienie/:id/platnosc`, działa zawsze).
 */
export const endpointyPlatnosci: Endpoint[] = [
  endpointBramkiTestowej,
  endpointZaplatyTestowej,
  endpointPonownejPlatnosci,
]
