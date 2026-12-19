/**
 * Przelewy24 — SZKIELET. Nie działa i nie udaje, że działa: `czySkonfigurowany()` zawsze zwraca false,
 * więc dostawca nie pojawia się na liście ani nie przyjmuje webhooków.
 *
 * Co dopisać (szczegóły i sposób testowania: docs/DOSTAWCY-PLATNOSCI.md):
 * 1. Zmienne `.env`: `P24_MERCHANT_ID`, `P24_POS_ID`, `P24_CRC`, `P24_API_KEY`, `P24_SANDBOX=1`.
 * 2. `rozpocznij`: `POST {host}/api/v1/transaction/register` (Basic auth posId:apiKey) z `sessionId`
 *    = id transakcji w sklepie, `amount` w groszach, `currency`, `email`, `urlReturn` = `z.adresPowrotu`,
 *    `urlStatus` = `{adresSklepu}/api/platnosci/przelewy24/webhook` i `sign` = SHA-384 z JSON
 *    `{"sessionId","merchantId","amount","currency","crc"}`. Odpowiedź daje `token`;
 *    przekierowanie: `{host}/trnRequest/{token}`. `idPlatnosci` = `sessionId`.
 * 3. `zweryfikujWebhook`: policz SHA-384 z JSON `{"merchantId","posId","sessionId","amount",
 *    "originAmount","currency","orderId","methodId","statement","crc"}` i porównaj z polem `sign`
 *    (porównanie w stałym czasie). Potem OBOWIĄZKOWO `PUT /api/v1/transaction/verify` — dopiero
 *    udana weryfikacja oznacza opłacenie. Zwróć `{ rodzaj: 'oplacona', idPlatnosci: sessionId, ... }`.
 */
import type { DostawcaPlatnosci } from './typy'

export const dostawcaPrzelewy24: DostawcaPlatnosci = {
  id: 'przelewy24',
  nazwa: 'Przelewy24',
  opis: 'Szybki przelew, BLIK lub karta przez Przelewy24.',
  czySkonfigurowany: () => false,
  async rozpocznij() {
    throw new Error('Dostawca Przelewy24 nie jest zaimplementowany (docs/DOSTAWCY-PLATNOSCI.md).')
  },
  async zweryfikujWebhook() {
    return null
  },
}
