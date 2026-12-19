# Jak dopisać dostawcę płatności

Ten plik opisuje, jak podłączyć nową bramkę (np. Przelewy24 albo PayU bez pośrednictwa Stripe) do warstwy
zamówienia sklepu. Projekt całości: `docs/PLATNOSCI.md`.

## Co już jest

| Plik | Rola |
|---|---|
| `src/platnosci/typy.ts` | interfejs `DostawcaPlatnosci`, `ZamowienieDoZaplaty`, `WynikRozpoczecia`, `ZdarzeniePlatnosci` |
| `src/platnosci/rejestr.ts` | lista dostawców (kolejność = kolejność dla klienta); `znajdzDostawce(id)` zwraca tylko skonfigurowanych, `dostawcyDoZamowienia(payload)` — skonfigurowanych i gotowych (`czyGotowy`) |
| `src/platnosci/podpis.ts` | HMAC-SHA256 z czasem (`t=…,v1=…`), porównanie odporne na pomiar czasu |
| `src/platnosci/webhook.ts` | wspólna obsługa `POST /api/platnosci/<id>/webhook` (podpis → transakcja → kwota i waluta → przejście) |
| `src/platnosci/przejscieStanu.ts` | jednorazowe przejście `oczekuje-na-platnosc → oplacone` |
| `src/platnosci/przelewy24.ts`, `payu.ts` | szkielety: `czySkonfigurowany()` zwraca `false`, w komentarzach opis API |
| `src/lib/zamowienie/statusy.ts` | `ID_DOSTAWCOW` — dopuszczalne identyfikatory |

Dostawca robi tylko dwie rzeczy: **rozpoczyna płatność** dla zamówienia policzonego przez serwer
i **weryfikuje webhook**, zamieniając go na `ZdarzeniePlatnosci`. Wszystko inne (szukanie transakcji,
porównanie kwoty, zmiana statusu, e-mail) robi wspólny kod — dostawca nie zmienia zamówień sam.

## Kroki

1. **Identyfikator.** Jeśli to nowy dostawca, dopisz go do `ID_DOSTAWCOW` w `src/lib/zamowienie/statusy.ts`.
   Opcje pól `dostawca` w `src/collections/Transakcje.ts` i `platnosc.dostawca`
   w `src/collections/Zamowienia/index.ts` liczą się z tej listy same, ich nie ruszasz. Dopisz za to:
   - nazwę dla panelu i e-maili w `ETYKIETY_DOSTAWCY` (`src/panel/etykiety.ts`; bez niej `typecheck`
     zgłosi błąd, bo to `Record<IdDostawcy, string>`);
   - nazwę operatora w `OPERATORZY` (`src/lib/sklep/dokumenty.ts`), jeśli to płatność online — z tej listy
     regulamin i polityka prywatności wymieniają operatora płatności.

   Potem `corepack pnpm generate:types`. (`przelewy24` i `payu` są już we wszystkich trzech miejscach.)
2. **Klucze w `.env`.** Dopisz zmienne do `.env.example` z pustymi wartościami i opisem, skąd je wziąć.
   Prawdziwe wartości tylko w `.env` (ignorowany przez git).
3. **`czySkonfigurowany()`** zwraca `true` dopiero przy komplecie kluczy, łącznie z kluczem do weryfikacji
   webhooka. Dostawca bez sekretu webhooka nie może się włączyć — inaczej nie da się potwierdzić płatności.
   Opcjonalne `czyGotowy({ payload })` sprawdza dane, które sprzedawca wpisuje w panelu (wzór: przelew
   w `src/platnosci/przelew.ts`); bez tej metody dostawca z kluczami jest od razu na liście dla klienta.
4. **`rozpocznij(z, { payload })`**:
   - kwotę bierz wyłącznie z `z.kwotaGrosze` (już policzona na serwerze, z dostawą), walutę z `z.waluta`;
   - do bramki wysyłaj tylko identyfikator/numer zamówienia jako odniesienie (żadnych danych koszyka
     w metadanych — mają limity i nie są potrzebne);
   - adresy powrotu: `z.adresPowrotu` (sukces) i `z.adresAnulowania` (rezygnacja); strona powrotu tylko
     wyświetla stan z bazy, niczego nie potwierdza;
   - jeśli bramka obsługuje klucz idempotencji, użyj `zamowienie-<id>`;
   - zwróć `{ rodzaj: 'przekierowanie', adres, idPlatnosci }`; `idPlatnosci` to identyfikator, który bramka
     odeśle w webhooku (zapisuje się w transakcji, pole unikalne);
   - `adres` zapisuje się w transakcji (`adresPlatnosci`) i służy też przyciskowi „Zapłać teraz”: serwer
     oddaje klientowi ten sam adres zamiast zakładać nową płatność (`src/lib/zamowienie/ponownaPlatnosc.ts`).
     Adres musi być `https://` i działać ponownie, dopóki płatność czeka; jeśli bramka tego nie daje,
     opisz to w pliku dostawcy;
   - przy błędzie bramki rzuć wyjątek — serwer oznaczy transakcję jako nieudaną, zamówienie jako anulowane
     i zwróci klientowi komunikat po polsku (szczegóły tylko w logu).
5. **`zweryfikujWebhook(surowe, naglowki)`**:
   - podpis licz z **surowego ciała** (`surowe`), nie z ponownie zserializowanego JSON-a;
   - porównuj stałoczasowo (`rowneBezpiecznie` z `podpis.ts`), sprawdzaj znacznik czasu, jeśli bramka go daje;
   - przy złym podpisie albo nieczytelnym ciele zwróć `null` (endpoint odpowie 400);
   - opłacenie mapuj na `{ rodzaj: 'oplacona', idPlatnosci, kwotaGrosze, waluta, idZdarzenia }` — kwota
     i waluta **z wiadomości bramki**, serwer porówna je z transakcją i przy niezgodności odpowie 409;
   - porażkę i wygaśnięcie na `nieudana` / `wygasla`, resztę na `inne` (odpowiedź 200, bez zmian).
6. **Rejestr.** Dodaj obiekt do listy w `src/platnosci/rejestr.ts`.
7. **Adres webhooka** u dostawcy: `https://<twoj-sklep>/api/platnosci/<id>/webhook`.
8. **CSP.** Przekierowanie na stronę bramki nie wymaga zmian w `next.config.ts`. Zmiana jest potrzebna tylko
   wtedy, gdy bramka osadza na stronie sklepu własny skrypt lub ramkę (dopisz jej domenę do `script-src`
   / `frame-src` i opisz powód w komentarzu).

## Przelewy24 (bez Stripe)

- Klucze: `P24_MERCHANT_ID`, `P24_POS_ID`, `P24_API_KEY` (raport), `P24_CRC`; tryb `P24_SANDBOX=true`
  przełącza na `sandbox.przelewy24.pl`.
- Rozpoczęcie: `POST /api/v1/transaction/register` (Basic Auth `posId:apiKey`), pole `sign` = SHA-384
  z JSON-a `{"sessionId","merchantId","amount","currency","crc"}`; `sessionId` = `idPlatnosci`.
  Przekierowanie: `https://secure.przelewy24.pl/trnRequest/<token>`.
- Powiadomienie (`urlStatus`): sprawdź `sign` = SHA-384 z `{"merchantId","posId","sessionId","amount",
  "originAmount","currency","orderId","methodId","statement","crc"}`. **Przed** zwróceniem `oplacona` trzeba
  wywołać `PUT /api/v1/transaction/verify` — bez tego P24 nie rozliczy wpłaty. Weryfikację wykonaj w
  `zweryfikujWebhook` (to jedyne miejsce z dostępem do treści powiadomienia).

## PayU

- Klucze: `PAYU_POS_ID`, `PAYU_CLIENT_ID`, `PAYU_CLIENT_SECRET`, `PAYU_SECOND_KEY` (MD5, do podpisu
  powiadomień); `PAYU_SANDBOX=true` → `secure.snd.payu.com`.
- Token: `POST /pl/standard/user/oauth/authorize` (`grant_type=client_credentials`).
- Rozpoczęcie: `POST /api/v2_1/orders` z `extOrderId` = `idPlatnosci`, `totalAmount` w groszach, `products`
  z serwera; odpowiedź 302 z `redirectUri`.
- Powiadomienie: nagłówek `OpenPayu-Signature` (`signature=…;algorithm=MD5|SHA-256;…`), podpis =
  skrót z `surowe + PAYU_SECOND_KEY`. Status `COMPLETED` → `oplacona`, `CANCELED` → `nieudana`.

## Testowanie

1. **Testy integracyjne** (`corepack pnpm test:int`) — wzorzec w `tests/int/bezpieczenstwo/webhook.int.spec.ts`:
   - ustaw klucze przez `vi.stubEnv` (atrapy, nigdy prawdziwe);
   - zbuduj podpisane ciało tak, jak robi to bramka (dla Stripe służy do tego
     `stripe.webhooks.generateTestHeaderString`), wywołaj `obsluzWebhook(payload, '<id>', cialo, naglowki)`;
   - obowiązkowe przypadki: brak podpisu, zły podpis, inna kwota, inna waluta, powtórzony webhook,
     kilka równoległych (dokładnie jedno `przeszlo`), dostawca bez kluczy → 404.
2. **Sandbox bramki** — wpisz klucze testowe do `.env`, uruchom `corepack pnpm dev`, wystaw lokalny adres
   tunelem (np. `stripe listen --forward-to localhost:3210/api/platnosci/stripe/webhook`, dla innych bramek
   dowolny tunel HTTPS) i złóż zamówienie przez `/api/zamowienie`.
3. **Bez bramki** — dostawca `testowy` przechodzi całą ścieżkę: przekierowanie na
   `/api/platnosci/testowy/bramka`, podpisany webhook, przejście stanu i e-mail. Włącznikiem jest flaga
   `PLATNOSCI_TESTOWE=1` w `.env`; do tego potrzebny jest `PLATNOSCI_TESTOWE_SEKRET` (klucz podpisu, min.
   16 znaków) i tryb `pnpm dev` albo testy (`NODE_ENV` równe `development` lub `test`). Sam sekret bez
   flagi niczego nie włącza, a w produkcji flaga zatrzymuje start sklepu. Wyłączasz go, usuwając
   `PLATNOSCI_TESTOWE=1`; pulpit panelu pokazuje wtedy „Płatność testowa wyłączona”.
