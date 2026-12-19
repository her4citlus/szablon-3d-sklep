/**
 * E-mail z linkiem do ustawienia nowego hasła (A-20). Link jest bezwzględny, z adresu sklepu
 * (`adresSklepu()` — to samo źródło co CORS/CSRF):
 * - administrator → `/admin/reset/<token>` (strona panelu Payload);
 * - klient → `/reset-hasla/<token>` na witrynie. Kontrakt dla strony witryny: formularz nowego hasła
 *   wysyła `POST /api/users/reset-password` z `{ token, password }`; hasło przechodzi politykę
 *   z `src/lib/bezpieczenstwo/hasla.ts` (błąd 400 na polu `password`).
 * Token ważny 1 godzinę (domyślne `forgotPassword.expiration` Payload).
 */
import type { PayloadRequest } from 'payload'

import { checkRole } from '@/access/utilities'
import { adresSklepu } from '@/lib/bezpieczenstwo/srodowisko.mjs'
import { nazwaZapasowa, sklepDoPoczty } from '@/lib/poczta/sklep'
import type { User } from '@/payload-types'

/**
 * Treść z nazwą sklepu z Ustawień, gdy Payload podał żądanie (wysyłka z `forgotPassword`). Bez
 * żądania (np. podgląd w teście) — od razu, z nazwą zapasową (`SITE_NAME`).
 */
function zNazwaSklepu(
  req: PayloadRequest | undefined,
  tresc: (nazwa: string) => string,
): string | Promise<string> {
  if (!req?.payload) return tresc(nazwaZapasowa())
  return sklepDoPoczty(req.payload).then((sklep) => tresc(sklep.nazwa))
}

const html = (tekst: string): string =>
  tekst.replace(/[&<>"']/g, (z) => `&#${z.charCodeAt(0)};`)

export function adresResetuHasla(token: string, uzytkownik: Pick<User, 'roles'> | null | undefined): string {
  const sciezka = checkRole(['admin'], uzytkownik as User) ? '/admin/reset/' : '/reset-hasla/'
  return `${adresSklepu()}${sciezka}${encodeURIComponent(token)}`
}

interface ArgumentyEmaila {
  req?: PayloadRequest
  token?: string
  user?: unknown
}

export const emailResetuHasla = {
  generateEmailSubject: (argumenty?: ArgumentyEmaila): string | Promise<string> =>
    zNazwaSklepu(argumenty?.req, (nazwa) => `Ustaw nowe hasło — ${nazwa}`),
  generateEmailHTML: (argumenty?: ArgumentyEmaila): string | Promise<string> => {
    const link = html(adresResetuHasla(argumenty?.token ?? '', argumenty?.user as User | undefined))
    return zNazwaSklepu(argumenty?.req, (nazwa) =>
      [
        '<p>Dzień dobry,</p>',
        `<p>ktoś (prawdopodobnie Ty) poprosił o ustawienie nowego hasła do konta w sklepie ${html(nazwa)}.</p>`,
        `<p><a href="${link}">Ustaw nowe hasło</a></p>`,
        `<p>Jeśli link nie działa, skopiuj ten adres do przeglądarki:<br>${link}</p>`,
        '<p>Link jest ważny przez godzinę. Jeśli to nie Ty, zignoruj tę wiadomość — hasło się nie zmieni.</p>',
        `<p>${html(nazwa)}</p>`,
      ].join('\n'),
    )
  },
}
