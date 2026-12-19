/**
 * Ochrona logowania (A-10) zamiast twardej blokady konta Payload (`maxLoginAttempts` = 0).
 *
 * Problem z blokadą konta: obcy, znając tylko adres administratora, mógł co 15 minut wysłać 5 złych
 * haseł i trzymać konto zablokowane bez końca — także przed prawdziwym właścicielem.
 *
 * Wybrany kompromis:
 * 1. limit na adres IP (10 prób / 15 min, `limitProbKont`) — jak dotąd;
 * 2. limit na parę „konto + adres IP” (5 prób / 15 min, zerowany po udanym logowaniu) — obcy blokuje
 *    tylko siebie; właściciel z innego adresu loguje się normalnie;
 * 3. limit na konto ze wszystkich adresów (20 prób / godz.) — po przekroczeniu każda kolejna próba
 *    na to konto jest spowalniana (3 s), a właściciel dostaje e-mail (najwyżej raz na dobę).
 * Przed rozproszonym zgadywaniem z wielu adresów chroni głównie polityka haseł (min. 10 znaków, bez
 * najczęstszych) — spowolnienie i e-mail tylko je utrudniają i sygnalizują.
 * Odpowiedzi nie zależą od tego, czy konto istnieje (429 dla każdego adresu e-mail; brak komunikatu
 * „konto zablokowane”), a dla nieznanego adresu liczona jest atrapa pbkdf2 (podobny czas odpowiedzi).
 */
import {
  APIError,
  type CollectionAfterLoginHook,
  type CollectionBeforeOperationHook,
  type Payload,
} from 'payload'

import { atrapaHasla } from '@/lib/bezpieczenstwo/atrapaHasla'
import {
  KOMUNIKAT_LIMITU,
  adresKlienta,
  czyWLimicie,
  kluczEmail,
  sprawdzLimit,
  wyzerujLimit,
} from '@/lib/bezpieczenstwo/limitProb'
import { naglowkiSklepu, sklepDoPoczty } from '@/lib/poczta/sklep'

export const SPOWOLNIENIE_LOGOWANIA_MS = 3_000

const kluczKontaIp = (email: string, ip: string): string => `${email}|${ip}`
const czekaj = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

async function powiadomWlasciciela(payload: Payload, email: string): Promise<void> {
  try {
    const konto = await payload.find({
      collection: 'users',
      where: { email: { equals: email } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      select: { email: true },
    })
    const adres = konto.docs[0]?.email
    if (!adres) return
    const dane = await sklepDoPoczty(payload)
    const sklep = dane.nazwa
    await payload.sendEmail({
      ...naglowkiSklepu(dane),
      to: adres,
      subject: `Nieudane próby logowania do konta — ${sklep}`,
      text: [
        'Dzień dobry,',
        '',
        `w ostatniej godzinie było wiele nieudanych prób zalogowania na Twoje konto w sklepie ${sklep}.`,
        'Jeśli to nie Ty, nie musisz nic robić — dopóki hasło jest długie i nieużywane w innych',
        'serwisach, zgadywanie nie powiedzie się. Dla pewności możesz zmienić hasło („Nie pamiętasz hasła?”).',
        '',
        sklep,
      ].join('\n'),
    })
  } catch (e) {
    payload.logger.error({
      err: e,
      msg: 'Nie udało się wysłać powiadomienia o nieudanych logowaniach.',
    })
  }
}

export const ochronaLogowania: CollectionBeforeOperationHook = async ({ args, operation, req }) => {
  if (operation !== 'login' || req.payloadAPI === 'local') return args
  const email = kluczEmail((args.data as { email?: unknown } | undefined)?.email)
  if (!email) return args
  const ip = adresKlienta(req.headers)

  const zIp = sprawdzLimit('logowanieKontoIp', kluczKontaIp(email, ip))
  if (!zIp.dozwolone) throw new APIError(KOMUNIKAT_LIMITU, 429, { ponowZaS: zIp.ponowZaS }, true)

  const naKonto = sprawdzLimit('logowanieKonto', email)
  if (!naKonto.dozwolone) {
    if (czyWLimicie('powiadomienieLogowania', email).dozwolone) {
      sprawdzLimit('powiadomienieLogowania', email)
      void powiadomWlasciciela(req.payload, email)
    }
    await czekaj(SPOWOLNIENIE_LOGOWANIA_MS)
  }
  await atrapaDlaNieznanegoKonta(req, email, (args.data as { password?: unknown }).password)
  return args
}

/**
 * Payload dla nieistniejącego konta odpowiada od razu, bez liczenia hasha — czas odpowiedzi
 * zdradzał, czy adres ma konto. Dla nieznanego adresu liczymy atrapę o tym samym koszcie.
 */
async function atrapaDlaNieznanegoKonta(
  req: Parameters<CollectionBeforeOperationHook>[0]['req'],
  email: string,
  haslo: unknown,
): Promise<void> {
  const konto = await req.payload.db.findOne({
    collection: 'users',
    where: { email: { equals: email } },
    req,
  })
  if (konto) return
  await atrapaHasla(
    typeof haslo === 'string' ? haslo : '',
    req.payload.config.auth.passwordHashIterations,
  )
}

/** Udane logowanie zeruje licznik „konto + adres IP” (licznik konta i IP zostaje). */
export const poUdanymLogowaniu: CollectionAfterLoginHook = ({ req, user }) => {
  const email = kluczEmail((user as { email?: unknown } | undefined)?.email)
  if (email) wyzerujLimit('logowanieKontoIp', kluczKontaIp(email, adresKlienta(req.headers)))
}
