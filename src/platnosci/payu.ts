/**
 * PayU — SZKIELET. Nie działa i nie udaje, że działa: `czySkonfigurowany()` zawsze zwraca false,
 * więc dostawca nie pojawia się na liście ani nie przyjmuje webhooków.
 *
 * Co dopisać (szczegóły i sposób testowania: docs/DOSTAWCY-PLATNOSCI.md):
 * 1. Zmienne `.env`: `PAYU_POS_ID`, `PAYU_CLIENT_ID`, `PAYU_CLIENT_SECRET`, `PAYU_SECOND_KEY`
 *    (tzw. drugi klucz MD5), `PAYU_SANDBOX=1`.
 * 2. `rozpocznij`: token OAuth (`POST /pl/standard/user/oauth/authorize`, grant `client_credentials`),
 *    potem `POST /api/v2_1/orders` z `extOrderId` = id transakcji w sklepie, `totalAmount` w groszach,
 *    `currencyCode`, `products` z serwera, `continueUrl` = `z.adresPowrotu`,
 *    `notifyUrl` = `{adresSklepu}/api/platnosci/payu/webhook`. Odpowiedź 302 daje `redirectUri`
 *    i `orderId` (to jest `idPlatnosci`).
 * 3. `zweryfikujWebhook`: nagłówek `OpenPayu-Signature` ma postać
 *    `sender=checkout;signature=<hex>;algorithm=MD5|SHA-256;content=DOCUMENT`. Policz
 *    `hash(surowe_cialo + PAYU_SECOND_KEY)` wskazanym algorytmem i porównaj w stałym czasie.
 *    `order.status === 'COMPLETED'` → opłacona; `CANCELED` → nieudana. Kwota: `order.totalAmount`.
 */
import type { DostawcaPlatnosci } from './typy'

export const dostawcaPayU: DostawcaPlatnosci = {
  id: 'payu',
  nazwa: 'PayU',
  opis: 'Szybki przelew, BLIK lub karta przez PayU.',
  czySkonfigurowany: () => false,
  async rozpocznij() {
    throw new Error('Dostawca PayU nie jest zaimplementowany (docs/DOSTAWCY-PLATNOSCI.md).')
  },
  async zweryfikujWebhook() {
    return null
  },
}
