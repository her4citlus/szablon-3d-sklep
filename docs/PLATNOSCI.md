# Zamówienie i płatności — projekt

Cel: sklep działa po pobraniu bez żadnej firmy płatniczej (przelew po wpisaniu danych do wpłaty w panelu),
a prawdziwego dostawcę podpina się samym wpisaniem kluczy do `.env`. Ustawienia „wybierz dostawcę” nie ma:
listę zna kod (`src/platnosci/rejestr.ts`), a klient widzi każdego dostawcę z rejestru, który ma komplet
kluczy (`czySkonfigurowany()`) i dane wymagane w panelu (`czyGotowy()`, np. rachunek przy przelewie).
Żadna ścieżka nie pozwala oznaczyć zamówienia jako opłaconego bez potwierdzenia z serwera dostawcy albo
ręcznej decyzji sprzedawcy w panelu.

## Dlaczego własna warstwa, a nie adapter Stripe z szablonu

Wtyczka `@payloadcms/plugin-ecommerce` (beta) ma otwarte błędy dokładnie w tym miejscu: kwota płatności to sama
suma koszyka bez dostawy (#15784), koszyk w metadanych Stripe przekracza limit przy ok. 8 pozycjach (#19017),
wyścigi przy równoległym potwierdzaniu (#20069, #19825). Kolekcje wtyczki (produkty, warianty, koszyki,
zamówienia, transakcje, adresy) zostają; wymieniamy tylko przepływ zamówienia i adaptery.

## Przepływ

1. **Koszyk** żyje po stronie serwera (kolekcja wtyczki). Klient wysyła tylko identyfikatory wariantów i ilości.
2. **`POST /api/zamowienie`** — jedyne wejście. Serwer:
   - waliduje dane schematem (zod): e-mail, adres, identyfikator dostawy, punkt odbioru gdy dostawa go wymaga,
     identyfikator dostawcy płatności, zgody;
   - czyta koszyk z bazy i **liczy wszystko od nowa z rekordów**: cena wariantu, dopłata rozmiaru, ilości,
     dostawa, próg darmowej dostawy; kwot od klienta nie przyjmuje wcale;
   - tworzy zamówienie `oczekuje-na-platnosc` i transakcję z kwotą, walutą i kluczem idempotencji (ponowne
     wysłanie formularza zwraca to samo zamówienie);
   - woła `dostawca.rozpocznij(zamowienie)` i zwraca klientowi instrukcję: przekierowanie, sekret formularza
     albo dane do przelewu.
3. **Potwierdzenie** przychodzi webhookiem `POST /api/platnosci/<dostawca>/webhook` albo z panelu. Serwer
   sprawdza podpis, znajduje transakcję po identyfikatorze płatności dostawcy, porównuje **kwotę i walutę**
   z zapisanymi i dopiero wtedy przechodzi `oczekuje-na-platnosc → oplacone`. Przejście jest jednorazowe
   (warunek w zapytaniu aktualizującym), więc powtórzony lub równoległy webhook niczego nie zmienia.
4. **Powrót klienta** ze strony dostawcy tylko wyświetla stan z bazy. Parametry adresu niczego nie zmieniają.
5. Gość ogląda swoje zamówienie przez losowy `accessToken` w adresie; bez niego i bez konta — 404.

## Interfejs dostawcy

```ts
interface DostawcaPlatnosci {
  id: IdDostawcy                   // 'przelew' | 'testowy' | 'stripe' | ... (ID_DOSTAWCOW)
  nazwa: string                    // tekst dla klienta
  opis: string                     // krótki opis w formularzu zamówienia
  czySkonfigurowany(): boolean     // klucze obecne w .env
  czyGotowy?(k: KontekstDostawcy): Promise<boolean>  // dane z panelu; brak metody = gotowy
  rozpocznij(z: ZamowienieDoZaplaty, k: KontekstDostawcy): Promise<
    | { rodzaj: 'przekierowanie'; adres: string; idPlatnosci: string }
    | { rodzaj: 'formularz'; sekretKlienta: string; idPlatnosci: string }
    | { rodzaj: 'instrukcja'; tresc: InstrukcjaPrzelewu }
  >
  zweryfikujWebhook?(surowe: string, naglowki: Headers): Promise<ZdarzeniePlatnosci | null>
}
```

Pełna definicja: `src/platnosci/typy.ts`. Rejestr (`src/platnosci/rejestr.ts`) ma dwie listy:
`dostawcyDoZamowienia` (skonfigurowani i gotowi; formularz i składanie zamówienia) oraz `znajdzDostawce`
(tylko skonfigurowani; webhooki i istniejące zamówienia, żeby puste pole w panelu nie blokowało
potwierdzenia wpłaty). Kolejność na liście klienta to kolejność w rejestrze.

Dostawcy w paczce:

| Dostawca | Stan | Opis |
|---|---|---|
| `przelew` | działa bez kluczy, po wpisaniu danych w panelu | przelew tradycyjny lub BLIK na telefon; klient dostaje dane i tytuł przelewu, sprzedawca oznacza wpłatę w panelu; `czyGotowy()` wymaga odbiorcy z numerem rachunku albo telefonu do BLIK (Ustawienia sklepu → Płatności), bez nich przelewu nie ma na liście; gdy nie ma też innego dostawcy, `/zamowienie` pokazuje „Sklep chwilowo nie przyjmuje zamówień” |
| `testowy` | tylko `pnpm dev` i testy, z flagą | udaje bramkę z podpisanym webhookiem; służy testom i pokazom; rejestruje się wyłącznie przy `NODE_ENV` równym `development` albo `test` **i** `PLATNOSCI_TESTOWE=1` w `.env`; w produkcji ta flaga zatrzymuje start sklepu |
| `stripe` | gotowy, wymaga kluczy | karty, BLIK, Przelewy24 przez Stripe; webhook z obowiązkowym `STRIPE_WEBHOOK_SECRET` (bez sekretu dostawca się nie włącza) |
| `przelewy24`, `payu` | szkielet + instrukcja | plik z interfejsem i opisem, co wypełnić; nie udajemy, że działają |

## Zabezpieczenia wokół

- uprawnienia: zamówienia, transakcje, koszyki, adresy, klienci — administrator albo właściciel; testy w bramce B3;
- ograniczenie liczby prób na `/api/zamowienie` (także na adres e-mail i IP w ciągu doby), logowaniu,
  rejestracji, resetowaniu hasła, linku do zamówienia i koszyku gościa; limit rozmiaru koszyka i ciała żądań;
- kwoty, pozycje i dane płatności zamówienia i transakcji niezmienialne przez API po utworzeniu (także dla
  administratora); zmienia je tylko kod serwera;
- `csrf` i `cors` Payload ustawione na adres sklepu; ciasteczka `httpOnly`, `sameSite=lax`, `secure` w produkcji;
- nagłówki: CSP (z wyjątkami tylko dla dostawcy płatności i mapy punktów), `X-Content-Type-Options`,
  `Referrer-Policy`, `frame-ancestors 'none'`;
- wgrywane pliki: tylko obrazy i GLB, limit rozmiaru, bez SVG od użytkowników; multipart na kolekcje
  plików przyjmowany tylko od zalogowanego administratora (`src/lib/bezpieczenstwo/przesylanie.ts`,
  opis w `docs/WDROZENIE.md`, „Wielkość żądań”);
- sekrety wyłącznie w `.env`; w produkcji start kończy się czytelnym błędem przy pustym lub krótszym niż
  32 znaki `PAYLOAD_SECRET`, adresie sklepu `localhost` albo bez `https://` i fladze dostawcy testowego
  (lista: `pnpm sprawdz-wdrozenie`, opis: `docs/WDROZENIE.md`);
- komunikaty błędów dla klienta bez szczegółów technicznych; szczegóły w logu serwera.

## Dostawa

Metody z ustawień sklepu. „Wymaga punktu” pokazuje pole wyboru paczkomatu: na start pole tekstowe z kodem
punktu i linkiem do wyszukiwarki, z miejscem na mapę InPost (Geowidget) po wpisaniu tokenu.

## Stan wdrożenia

Warstwa serwerowa i strony witryny (`/zamowienie`, `/zamowienie/[id]?token=…`) działają na kontrakcie
z `src/lib/zamowienie/`.

**Kontrakt dla witryny** (`src/lib/zamowienie/`):
- `schemat.ts` — `schematZamowienia` (zod), typ `DaneZamowienia`, `NAGLOWEK_IDEMPOTENCJI`;
- `klient.ts` — `zlozZamowienie(dane, kluczIdempotencji)` → `WynikZamowienia`
  (`przekierowanie` | `instrukcja` | `bledy` | `blad`), `nowyKluczIdempotencji()`,
  `zaplacPonownie(id, token)` („Zapłać teraz”, niżej);
- `index.ts` (tylko serwer) — `pobierzDostawcowPlatnosci()` (lista z `dostawcyDoZamowienia`),
  `pobierzZamowienie(id, token?)` → widok albo `null` (404).

**Endpointy:** `POST /api/zamowienie`; `POST /api/zamowienie/:id/platnosc` („Zapłać teraz”, działa
zawsze); `POST /api/platnosci/<dostawca>/webhook`; `GET /api/platnosci/testowy/bramka`,
`POST /api/platnosci/testowy/zaplac` (tylko poza produkcją, w produkcji 404).
Ścieżki `/api/payments/*` wtyczki nie są rejestrowane (`paymentMethods: []`).

**E-mail do sprzedawcy o nowym zamówieniu** (`wyslijDoSprzedawcy` w `src/lib/zamowienie/poczta.ts`): po
każdym złożonym zamówieniu (przelew i online) wiadomość „Nowe zamówienie <numer>: <kwota>” idzie na
„E-mail kontaktowy” z Ustawień sklepu: kwota, sposób płatności, stan, imię i miasto klienta, pozycje
i link do zamówienia w panelu. Bez adresu — błąd w logu; bez `SMTP_HOST` — wpis w logu zamiast wysyłki.
Błąd poczty nie blokuje zamówienia.

**Statusy zamówienia** zastępują pole `status` wtyczki (ta sama nazwa pola, inne wartości):
`oczekuje-na-platnosc → oplacone | anulowane`, `oplacone → w-druku | wyslane | anulowane`,
`w-druku → wyslane | anulowane`, `anulowane → oplacone` (tylko ze znacznikiem wpłaty po anulowaniu albo
automatycznego anulowania — niżej). Zmienia je tylko administrator (hook pilnuje tabeli przejść); z kodu
serwera — wyłącznie przez flagę kontekstu `zamowienieZmianaSystemowa` (webhook, anulowanie po błędzie).
Kwota razem to pole `amount` wtyczki; obok `kwotaPozycji` i `kwotaDostawy`. Status transakcji wtyczki
(`pending/succeeded/failed/expired`) zostaje.

**Jednorazowe przejścia** robi warunek w samym `UPDATE … WHERE … RETURNING` (drizzle z adaptera):
`oczekuje-na-platnosc → oplacone` (`src/platnosci/przejscieStanu.ts`) i zajęcie koszyka
`purchasedAt IS NULL → teraz` (`src/lib/zamowienie/zajecieKoszyka.ts`). SQLite serializuje zapisy;
na Postgresie to samo zapytanie jest poprawne przy READ COMMITTED (drugi UPDATE czeka na blokadę wiersza
i ponownie sprawdza WHERE) — zmienia się tylko import (`@payloadcms/db-postgres/drizzle`) i typ adaptera.
Idempotencję żądań rozstrzyga unikalny indeks na `orders.kluczIdempotencji`.

**Płatność nieudana lub wygasła** (webhook): transakcja `failed/expired`, zamówienie `anulowane`, koszyk
zwolniony, żeby klient mógł zamówić ponownie. Strona anulowanego zamówienia sprawdza, czy ta przeglądarka
nadal trzyma zwolniony koszyk (`koszykId` w widoku zamówienia); jeśli tak, mówi, że rzeczy wróciły do
koszyka, i prowadzi do `/zamowienie` (`src/components/sklep/zamowienie/PowrotDoKoszyka.tsx`).

**Powrót do płatności — „Zapłać teraz”** (`src/lib/zamowienie/ponownaPlatnosc.ts`, endpoint
w `src/lib/zamowienie/endpoint.ts`). Strona zamówienia, które czeka na płatność online, ma przycisk
„Zapłać teraz”; po powrocie z bramki bez płacenia (`?anulowano=1` w adresie powrotu) mówi wprost, że
płatność trzeba dokończyć. Przycisk woła `POST /api/zamowienie/:id/platnosc` z ciałem `{ "token": "…" }`
(token z adresu strony; zalogowany właściciel może go nie mieć):
- **200** `{ rodzaj: 'przekierowanie', adres, zamowienie }` — adres tej samej sesji płatności, którą serwer
  otworzył przy składaniu zamówienia (zapisany w transakcji `pending` tego dostawcy). Nowej sesji serwer
  nie zakłada, więc jedno zamówienie ma jedną sesję i klient nie zapłaci dwa razy; kwota pochodzi
  wyłącznie z zapisanej transakcji;
- **404** — brak zamówienia, zły identyfikator albo brak dostępu (zły token, cudze konto); jedna
  odpowiedź dla wszystkich przypadków;
- **409** — zamówienie nie czeka już na płatność; płatność przelewem (dane do wpłaty są na stronie);
  dostawca bez webhooka albo niedostępny; brak otwartej transakcji, niezgodna kwota lub waluta albo brak
  bezpiecznego adresu sesji (klient dostaje prośbę o kontakt, szczegóły w logu);
- **413** — ciało większe niż 2 KB; **400** — nieczytelny JSON;
- **429** z `Retry-After` — limit prób z jednego adresu (osobny licznik, nie zjada limitu składania
  zamówień; liczy się każda próba, także ze złym tokenem).

Ograniczenia: dla Stripe działa, dopóki sesja Checkout jest otwarta (domyślnie 24 h). Ścieżka jest
sprawdzona testem B2 na dostawcy `testowy` i testami integracyjnymi, **nie na prawdziwych kluczach
Stripe**. Jeśli webhook `checkout.session.expired` nie dojdzie, zamówienie zostaje „oczekuje na
płatność”, a „Zapłać teraz” prowadzi do wygasłej sesji Stripe — sprzedawca anuluje je wtedy ręcznie
w panelu.

**Wpłata po anulowaniu** (`src/platnosci/wplataPoAnulowaniu.ts`): gdy dostawca potwierdzi płatność dla
zamówienia, które jest już anulowane (spóźniony webhook, ręczne anulowanie), zamówienie **zostaje
anulowane**, ale pieniądze nie giną bez śladu:
- transakcja przechodzi na `succeeded` (jednym warunkowym `UPDATE`, więc powtórzony webhook nie robi nic
  drugi raz);
- na zamówieniu pojawia się trwały znacznik „Wpłata do wyjaśnienia” (kwota, waluta, czas, dostawca, id
  płatności) — pole tylko do odczytu, zapisuje je wyłącznie serwer;
- sprzedawca dostaje e-mail na adres z Ustawień sklepu (pole e-mail kontaktowy; bez adresu — błąd w logu);
- webhook odpowiada 200 (`przejscie: "niedozwolone"`, `wplataDoWyjasnienia: true`), żeby dostawca nie
  ponawiał.
Sprzedawca zwraca pieniądze w panelu dostawcy albo — jeśli realizuje zamówienie — zmienia status na
„Opłacone” (to przejście jest dozwolone tylko przy tym znaczniku). Po przywróceniu transakcje wygasłe lub
nieudane przechodzą na `succeeded`, a klient dostaje zwykły e-mail o opłaceniu; koszyk pozostaje zwolniony.

**Płatność do sprawdzenia** (`src/platnosci/doWyjasnienia.ts`, kolekcja `sprawy-platnosci`): niezgodna
kwota lub waluta, brak potwierdzenia po 25 h, zwrot, nieudany zwrot, spór i możliwa druga wpłata nie
zmieniają stanu zamówienia ani płatności — każda zapisuje osobny wpis sprawy (powód, kwota, waluta,
dostawca, id płatności, czas). Unikalny indeks na kluczu `zamówienie|powód|id płatności|kwota` sprawia,
że powtórzony webhook (także dwa równoległe albo na przemian A, B, A) nie doda drugiego wpisu ani
e-maila; nowa sprawa nigdy nie nadpisuje starszej. Dane do e-maila sklep czyta przed zapisem sprawy:
błąd przed zapisem nie zostawia wpisu, więc ponowiony webhook wyśle e-mail dokładnie raz. Sprawy czyta
i rozstrzyga (pole „Rozstrzygnięta”, data i autor wpisywane przez serwer, notatka) wyłącznie
administrator; tworzy je tylko serwer, usunąć ich nie można. Klient nie widzi ich przez API zamówienia.

**Nieopłacony przelew** (`src/lib/porzadki.ts`): zamówienie z płatnością `przelew`, które czeka na wpłatę
dłużej niż `PRZELEW_DNI_NA_WPLATE` dni (`.env`, domyślnie 7), jest anulowane automatycznie: status
`anulowane`, znacznik `anulowanoAutomatycznieO`, transakcja `expired`, koszyk zwolniony. Sprawdzanie nie
potrzebuje crona — uruchamia się w tle przy ruchu w sklepie (nowy koszyk, nowe zamówienie), najwyżej raz
na godzinę w procesie; przy okazji usuwa porzucone koszyki gości starsze niż 30 dni. Jeśli przelew dojdzie
po anulowaniu, administrator przywraca zamówienie do „Opłacone” (dozwolone dzięki znacznikowi).

**Różnice względem projektu powyżej:**
- `frame-ancestors 'self'` zamiast `'none'` — podgląd na żywo w panelu osadza stronę sklepu w ramce;
- CSP ma wyjątki dla `<model-viewer>` (`wasm-unsafe-eval`, `blob:` w `img-src`, `connect-src`
  i `worker-src`) bez obcych domen: dekodery modeli skompresowanych (Draco, KTX2/Basis) sklep podaje sam
  z `public/dekodery`, a nie z CDN Google (`gstatic.com`). Tylko pod `/admin` jest wyjątek dla edytora
  kodu Monaco z `cdn.jsdelivr.net`. Opis każdego wyjątku i aktualna lista: `next.config.ts`;
- limit prób liczy w pamięci procesu (opis ograniczeń w `src/lib/bezpieczenstwo/limitProb.ts`); adres
  klienta: przy `ZAUFANE_PROXY=0` (domyślnie) z samego połączenia, `X-Forwarded-For` ignorowany; przy 1 lub
  2 — N-ty wpis od prawej w `X-Forwarded-For` (kiedy które: `docs/WDROZENIE.md`); adresy IPv6 liczone
  po sieci /64.

**Niezrobione / do decyzji:** brak mapy punktów InPost (pole tekstowe z kodem); dostawcy `przelewy24`
i `payu` to szkielety (`docs/DOSTAWCY-PLATNOSCI.md`); Stripe sprawdzony tylko testami z lokalnie
podpisanymi zdarzeniami — bez kluczy testowych nie było prawdziwej sesji Checkout (dotyczy też
„Zapłać teraz” i wygaśnięcia sesji).
