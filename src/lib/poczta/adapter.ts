/**
 * Adapter poczty Payload.
 * - Gdy w `.env` jest `SMTP_HOST` — wysyłka przez nodemailer (`SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`,
 *   `SMTP_FROM`, `SMTP_SECURE=1` dla portu 465).
 * - Bez SMTP — wiadomości są tylko zapisywane w logu serwera i nic nie blokują. Poza produkcją log
 *   zawiera pełną treść (wygodne przy testach); w produkcji tylko adresata i temat, bo treść może
 *   zawierać np. link do resetu hasła.
 */
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import type { EmailAdapter, SendEmailOptions } from 'payload'

/** Adres nadawcy z `SMTP_FROM`. Nazwę nadawcy e-maili sklepu bierze się z Ustawień (`./sklep.ts`). */
export const adresNadawcy = (): string => process.env.SMTP_FROM?.trim() || 'sklep@localhost'
/** Nazwa domyślna — tylko dla wiadomości bez własnego nadawcy (np. reset hasła z Payload). */
const nazwaNadawcy = (): string => process.env.SITE_NAME?.trim() || 'Sklep'

const doTekstu = (wartosc: SendEmailOptions['to']): string => {
  if (!wartosc) return ''
  return typeof wartosc === 'string' ? wartosc : JSON.stringify(wartosc)
}

export const adapterLogujacy: EmailAdapter = ({ payload }) => ({
  name: 'log-serwera',
  defaultFromAddress: adresNadawcy(),
  defaultFromName: nazwaNadawcy(),
  sendEmail: async (wiadomosc) => {
    const produkcja = process.env.NODE_ENV === 'production'
    payload.logger.info({
      msg: 'E-mail nie został wysłany (brak SMTP_HOST w .env) — zapis w logu zamiast wysyłki.',
      do: doTekstu(wiadomosc.to),
      temat: wiadomosc.subject,
      ...(produkcja ? {} : { tresc: wiadomosc.text ?? wiadomosc.html }),
    })
    return { zapisanoWLogu: true }
  },
})

/**
 * Limit każdego etapu rozmowy z serwerem SMTP. Domyślne limity nodemailera to do 2 minut, a e-mail
 * wysyłamy w trakcie odpowiedzi klientowi (złożenie zamówienia, webhook) — zawieszony serwer poczty
 * nie może jej tyle wstrzymywać. Po przekroczeniu wysyłka kończy się błędem (log + historia zamówienia).
 */
export const LIMIT_CZASU_SMTP_MS = 10_000

export function opcjeTransportuSmtp(host: string) {
  const port = Number(process.env.SMTP_PORT || 587)
  return {
    host,
    port,
    secure: process.env.SMTP_SECURE === '1' || port === 465,
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? '' }
      : undefined,
    connectionTimeout: LIMIT_CZASU_SMTP_MS,
    greetingTimeout: LIMIT_CZASU_SMTP_MS,
    socketTimeout: LIMIT_CZASU_SMTP_MS,
  }
}

export function adapterPoczty(): EmailAdapter | Promise<EmailAdapter> {
  const host = process.env.SMTP_HOST?.trim()
  if (!host) return adapterLogujacy
  return nodemailerAdapter({
    defaultFromAddress: adresNadawcy(),
    defaultFromName: nazwaNadawcy(),
    skipVerify: true,
    transportOptions: opcjeTransportuSmtp(host),
  })
}
