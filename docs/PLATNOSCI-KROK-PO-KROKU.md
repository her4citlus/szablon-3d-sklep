# Płatności krok po kroku

Sklep ma dwa sposoby płatności, z których możesz korzystać od razu albo po krótkiej konfiguracji:

| Sposób | Co klient widzi | Kto potwierdza wpłatę | Co trzeba ustawić |
|---|---|---|---|
| Przelew lub BLIK na telefon | dane do przelewu po złożeniu zamówienia | Ty, w panelu | dane w panelu |
| Stripe | „Karta, BLIK lub Przelewy24”, płatność na stronie Stripe | Stripe, automatycznie | konto Stripe i dwa klucze w `.env` |

Przelew pojawia się na liście płatności dopiero wtedy, gdy w panelu są dane do wpłaty: odbiorca
z numerem rachunku albo telefon do BLIK-a (część 1). Stripe pojawia się dopiero, gdy w `.env` są
oba klucze. Gdy nie ma ani danych do przelewu, ani Stripe, sklep pokazuje przy zamówieniu „Sklep
chwilowo nie przyjmuje zamówień” i nie da się nic zamówić. Dostawcy Przelewy24 i PayU bez
pośrednictwa Stripe są w kodzie tylko szkieletem dla programisty (docs/DOSTAWCY-PLATNOSCI.md) i nie
pojawiają się w sklepie.

Żadna droga nie pozwala klientowi samemu oznaczyć zamówienia jako opłacone. Stan „Opłacone” ustawia
albo Stripe (po sprawdzeniu podpisu, kwoty i waluty), albo Ty w panelu.

## Zanim zaczniesz przyjmować pieniądze

Sprawdź sam, na jakiej podstawie możesz sprzedawać: czy wystarczy działalność nierejestrowana,
czy potrzebujesz firmy, jakie masz obowiązki podatkowe. Ta instrukcja tego nie rozstrzyga.
Operator płatności (np. Stripe) przy aktywacji konta zapyta o dane osoby lub firmy i o rachunek
bankowy do wypłat. Bez tego nie wypłaci pieniędzy.

## 1. Przelew i BLIK na telefon

1. W panelu otwórz **Ustawienia → Ustawienia sklepu**, zakładka **Płatności**.
2. Wpisz:
   - Odbiorca przelewu: imię i nazwisko albo nazwa firmy, tak jak w banku;
   - Numer rachunku: 26 cyfr, może być z „PL” i spacjami. Panel sprawdza sumę kontrolną, więc źle
     przepisany numer nie da się zapisać;
   - Telefon do przelewu BLIK (opcjonalnie): 9 cyfr, może być z +48;
   - Dopisek dla klienta (opcjonalnie), np. „Wysyłamy po zaksięgowaniu wpłaty”.
3. Zapisz.

Wystarczy odbiorca z numerem rachunku albo sam telefon do BLIK-a. Bez żadnego z nich sklep nie
pokazuje klientom płatności przelewem.

Co się dzieje dalej:

- klient po złożeniu zamówienia widzi dane do przelewu, kwotę i tytuł przelewu (tytułem jest numer
  zamówienia). Te same dane dostaje e-mailem;
- zamówienie ma stan „Czeka na płatność”;
- Ty dostajesz e-mail „Nowe zamówienie <numer>: <kwota>” na adres z pola „E-mail kontaktowy”
  (Ustawienia sklepu, zakładka Sklep). Bez tego pola albo bez ustawionej poczty powiadomienie
  trafia tylko do logu sklepu;
- gdy zobaczysz wpłatę na koncie, otwórz zamówienie w panelu i kliknij „Oznacz jako opłacone”.
  Panel zapyta: „Potwierdzasz, że wpłata <kwota> za <numer> jest na koncie?”. Porównaj kwotę
  i tytuł przelewu z bankiem i kliknij „Tak, wpłata jest na koncie”. Tego kroku nie da się cofnąć.
  Klient dostaje e-mail, że płatność przyjęto. Panel zapisuje, kto i kiedy potwierdził wpłatę;
- zamówienie przelewem, za które nikt nie zapłacił przez 7 dni, sklep sam anuluje i wysyła klientowi
  e-mail. Sprawdza to co godzinę, gdy sklep działa (i dodatkowo przy ruchu w sklepie), więc
  anulowanie może przyjść do godziny później niż równo po 7 dniach. Liczbę dni
  (od 1 do 60) zmienisz w `.env`: `PRZELEW_DNI_NA_WPLATE`. Jeśli przelew przyjdzie po anulowaniu,
  możesz w zamówieniu przywrócić stan „Opłacone”.

Dopóki zakładka Płatności jest pusta, lista „Zanim wpuścisz klientów” na pulpicie pokazuje punkt
„Dane do przelewu” jako do zrobienia.

## 2. Stripe: konto i tryb testowy

Stripe to firma, która przyjmuje płatności kartą, BLIK-iem i przez Przelewy24 i przelewa je na Twój
rachunek, pobierając prowizję. Aktualne opłaty sprawdź na stronie Stripe.

Stripe ma dwa tryby. **Testowy** (w panelu Stripe nazywany „Test mode” albo „Sandbox”) udaje
płatności: nic nie jest pobierane. **Produkcyjny** („Live”) pobiera prawdziwe pieniądze. Każdy tryb
ma własne klucze i własne webhooki.

1. Załóż konto na [stripe.com](https://stripe.com). Do trybu testowego nie trzeba jeszcze podawać
   danych do wypłat.
2. **Metody płatności.** W panelu Stripe, w ustawieniach płatności (Payment methods), włącz
   Cards, BLIK i Przelewy24. Sklep nie wybiera metod sam: na stronie płatności Stripe pokaże te,
   które tu włączysz i które działają dla złotówek.
3. **Klucz tajny.** W części dla programistów (Developers → API keys) skopiuj „Secret key”.
   W trybie testowym zaczyna się od `sk_test_`. Wpisz go do `.env`:

   ```
   STRIPE_SECRET_KEY=sk_test_...
   ```

   Nie pokazuj tego klucza nikomu i nie wklejaj go na Discordzie.

4. **Webhook**, czyli wiadomość, którą Stripe wysyła do sklepu po płatności. Bez niego sklep nie
   dowie się, że klient zapłacił, i Stripe się nie włączy.

   **Na serwerze** (sklep działa pod Twoją domeną z HTTPS): w panelu Stripe dodaj punkt odbioru
   (Developers → Webhooks, „Add endpoint” albo „Add destination”). Stripe prowadzi przez kilka
   ekranów; wybierz na nich:

   - **zdarzenia z „Your account”** (Twoje konto), nie z kont połączonych (Connected accounts);
   - **format zdarzeń „Snapshot”**. Panel Stripe może podpowiadać format „Thin” (cienki). **Nie
     wybieraj go**: sklep czyta dane płatności z pełnego zdarzenia. Zdarzenia „Thin” sklep odrzuca
     (kod 400 w panelu Stripe), a na e-mail kontaktowy przychodzi ostrzeżenie „Webhook płatności
     w złym formacie”. Zamówienia nie przejdą wtedy na „Opłacone”, dopóki nie poprawisz formatu;
   - **wersję API**: jeśli Stripe pozwala wybrać, wybierz `2025-08-27.basil`. Na tej wersji sklep
     rozmawia ze Stripe. Jeśli lista jej nie ma, zostaw domyślną (część 7: tego nikt nie sprawdził);
   - **dokładnie te siedem zdarzeń** (wpisz nazwę w wyszukiwarkę zdarzeń i zaznacz):

     - `checkout.session.completed`
     - `checkout.session.async_payment_succeeded`
     - `checkout.session.async_payment_failed`
     - `checkout.session.expired`
     - `charge.refunded` (zwrot pieniędzy klientowi, także częściowy)
     - `refund.failed` (zwrot nie dotarł do klienta)
     - `charge.dispute.created` (klient zakwestionował płatność w banku)

     Pierwsze cztery zmieniają stan zamówienia. Trzy ostatnie stanu nie zmieniają: zamówienie
     dostaje sprawę „Płatność do sprawdzenia”, a Ty e-mail (część 3). Innych zdarzeń sklep nie
     obsługuje: odpowiada na nie kodem 200 i niczego nie zmienia, więc ich nie zaznaczaj;
   - **typ punktu odbioru „Webhook endpoint”** i adres:

     ```
     https://twoj-sklep.pl/api/platnosci/stripe/webhook
     ```

   Po zapisaniu skopiuj „Signing secret” (zaczyna się od `whsec_`) do `.env`:

   ```
   STRIPE_WEBHOOK_SECRET=whsec_...
   ```

   **Na komputerze** Stripe nie dosięgnie adresu `localhost`. Zainstaluj Stripe CLI (program
   z dokumentacji Stripe), zaloguj się w nim (`stripe login`) i przy działającym sklepie uruchom
   w drugim oknie PowerShella:

   ```powershell
   corepack pnpm stripe-webhooks
   ```

   Program wypisze sekret `whsec_…`. Wpisz go jako `STRIPE_WEBHOOK_SECRET` i nie zamykaj tego okna
   podczas prób.

5. Uruchom sklep ponownie. Na pulpicie panelu punkt „Płatności online (Stripe)” zmieni się na
   gotowy, a przy zamówieniu pojawi się „Karta, BLIK lub Przelewy24”.

**Próba.** Złóż zamówienie i wybierz tę płatność. Sklep przeniesie Cię na stronę Stripe. W trybie
testowym zapłać kartą testową `4242 4242 4242 4242`, dowolną przyszłą datą ważności i dowolnym CVC.
Po powrocie do sklepu zamówienie zmieni stan na „opłacone”, zwykle w ciągu kilku sekund. Inne
testowe dane (np. BLIK) znajdziesz w dokumentacji Stripe, w części o testowaniu.

Jeśli stan się nie zmienia: sprawdź w panelu Stripe przy webhooku, czy zdarzenia dochodzą i z jakim
kodem odpowiedzi.

| Kod u Stripe | Co znaczy | Co zrobić |
|---|---|---|
| 200 | sklep przyjął zdarzenie | jeśli stan i tak się nie zmienił, sprawdź na pulpicie „Płatności online do sprawdzenia” |
| 400 | zły podpis albo zły format zdarzeń | przy złym podpisie: `STRIPE_WEBHOOK_SECRET` z innego trybu albo z innego punktu odbioru. Wpisz sekret tego punktu i uruchom sklep ponownie. Sklep wysyła też e-mail „Webhook płatności odrzucany”. Przy formacie „Thin” przychodzi e-mail „Webhook płatności w złym formacie”: utwórz punkt odbioru od nowa z formatem „Snapshot” |
| 404 | Stripe w sklepie wyłączony albo zdarzenie dotyczy zamówienia, którego sklep nie zna | sprawdź oba klucze w `.env`. Płatności spoza sklepu (np. linki do płatności utworzone ręcznie w Stripe) dostają 200 i nic nie zmieniają |
| 409 | kwota lub waluta różni się od zamówienia | zamówienie dostaje sprawę „Płatność do sprawdzenia” ([OBSLUGA-SKLEPU.md](OBSLUGA-SKLEPU.md#płatność-do-sprawdzenia)) |
| 500 | błąd po stronie sklepu albo chwilowy brak połączenia ze Stripe | Stripe sam ponawia zdarzenie przez kilka dni. Gdy błąd się powtarza, przeczytaj log sklepu (wpis „Webhook stripe: błąd obsługi”) |

## 3. Co widzisz w panelu przy płatności Stripe

- Zamówienie samo przechodzi z „Czeka na płatność” na „Opłacone”. Klient dostaje e-mail
  o przyjęciu płatności. Szczegóły płatności są w zwiniętej sekcji „Dane techniczne” na dole
  zamówienia: sposób płatności, „Numer płatności u operatora” (identyfikator sesji Stripe), czas
  opłacenia i kto potwierdził wpłatę.
- Zamówienia opłacane online, które czekają na operatora płatności, nie trafiają na pulpicie na listę
  „Zamówienia do obsłużenia”: nie masz przy nich nic do zrobienia.
- Klient, który zamknął stronę Stripe albo wrócił do sklepu bez płacenia, widzi na stronie
  zamówienia przycisk „Zapłać teraz”. Przycisk otwiera tę samą płatność w Stripe, a nie nową, więc
  klient nie zapłaci dwa razy za jedno zamówienie. Przycisk jest widoczny, dopóki zamówienie czeka
  na płatność.
- Gdy płatność się nie uda albo klient jej nie dokończy i sesja płatności Stripe wygaśnie (Stripe
  domyślnie daje na to 24 godziny), Stripe zgłasza to sklepowi, a zamówienie przechodzi na
  „Anulowane”. Rzeczy z zamówienia wracają do koszyka. Klient, który otworzy stronę zamówienia
  w tej samej przeglądarce, przeczyta, że rzeczy wróciły do koszyka, i zobaczy przycisk „Spróbuj
  ponownie”.
- Gdy wpłata przyjdzie za zamówienie, które jest już anulowane, zamówienie zostaje anulowane, ale
  dostaje znacznik „Wpłata do wyjaśnienia”, pojawia się na pulpicie w „Płatności do wyjaśnienia”,
  a na e-mail kontaktowy z ustawień sklepu przychodzi powiadomienie. Wtedy albo zwracasz pieniądze
  w panelu Stripe, albo przywracasz zamówienie do „Opłacone” i je realizujesz.
- Gdy Stripe potwierdzi inną kwotę niż w zamówieniu albo przez ponad 25 godzin nie da znać, czy
  klient zapłacił, zamówienie nie zmienia stanu, ale dostaje sprawę „Płatność do sprawdzenia”
  i trafia na pulpicie do „Płatności online do sprawdzenia”. Każda sprawa to osobny wpis
  w zamówieniu; po załatwieniu zaznacz w niej „Rozstrzygnięta” (to nie zmienia stanu zamówienia).
  Co wtedy zrobić: [OBSLUGA-SKLEPU.md](OBSLUGA-SKLEPU.md#płatności-które-trzeba-sprawdzić).
- Zwroty pieniędzy robisz w panelu Stripe. Sklep ich nie wykonuje, ale je odnotowuje: po zwrocie
  (całym albo części) zamówienie dostaje sprawę „Płatność do sprawdzenia” z kwotą zwrotu,
  a na e-mail kontaktowy przychodzi „Zwrot płatności”. Stan zamówienia się nie zmienia, a anulowanie
  zamówienia w panelu sklepu nie zwraca pieniędzy. Po zwrocie anuluj zamówienie w panelu sam
  (o ile nie jest już wysłane). Gdy zwrot nie dotrze do klienta (np. karta wygasła), dostajesz
  e-mail „Nieudany zwrot płatności”: pieniądze wróciły na saldo Stripe i trzeba je oddać inaczej.
- Spory (klient kwestionuje płatność w banku) obsługujesz w panelu Stripe. Sklep dostaje od Stripe
  wiadomość o sporze: zamówienie dostaje sprawę „Płatność do sprawdzenia”, a Ty e-mail „Spór
  o płatność” z terminem na dowody. Odpowiedz w panelu Stripe przed tym terminem (przy BLIK-u bywa
  krótki); bez odpowiedzi spór przepada.
- Anulowanie zamówienia (przyciskiem w panelu albo samoczynnie przez porządki) zamyka też otwartą
  stronę płatności w Stripe, żeby klient nie zapłacił za anulowane zamówienie. Gdy Stripe chwilowo
  nie odpowiada, anulowanie i tak się udaje, a ewentualna późniejsza wpłata dostaje znacznik
  „Wpłata do wyjaśnienia” jak wyżej.
- Przycisk „Oznacz jako opłacone” w panelu zawsze pyta o potwierdzenie z kwotą i numerem
  zamówienia. Przy płatności Stripe pytanie przypomina, że zwykle robi to Stripe sam. Zaznacz ręcznie
  tylko wtedy, gdy widzisz pieniądze na swoim koncie. Tego kroku nie da się cofnąć. Sklep zamyka
  wtedy otwartą stronę płatności w Stripe. Gdy klient mimo to zapłaci przez Stripe, zamówienie
  dostaje sprawę „Płatność do sprawdzenia” (możliwa druga wpłata), a Ty e-mail: zwróć wtedy jedną
  z wpłat.

## 4. Przejście z trybu testowego na prawdziwy

1. W panelu Stripe aktywuj konto: dane osoby lub firmy, rachunek do wypłat. Stripe może poprosić
   o dokumenty.
2. Przełącz panel Stripe na tryb produkcyjny (Live). Sprawdź tam włączone metody płatności (Cards,
   BLIK, Przelewy24); ustawienia trybu testowego nie przenoszą się same.
3. Skopiuj klucz `sk_live_…` i dodaj **nowy** webhook w trybie produkcyjnym: ten sam adres, format
   „Snapshot”, te same siedem zdarzeń. Skopiuj jego nowy sekret `whsec_…`.
4. Na serwerze podmień w `.env` obie wartości: `STRIPE_SECRET_KEY` i `STRIPE_WEBHOOK_SECRET`.
5. Uruchom sklep ponownie (`sudo systemctl restart sklep`, docs/WDROZENIE.md). Przebudowa nie jest
   potrzebna.
6. Uruchom `corepack pnpm sprawdz-wdrozenie`. Ostrzeżenie „Klucz Stripe jest testowy” ma zniknąć.
7. Zrób jedną prawdziwą płatność na małą kwotę i zwróć ją w panelu Stripe.

Klucz `sk_test_` na serwerze nie blokuje startu, ale panel i `sprawdz-wdrozenie` ostrzegają: klient
przejdzie płatność, a pieniądze nie zostaną pobrane.

## 5. Czego nie włączać na serwerze

- **`PLATNOSCI_TESTOWE`.** Ta flaga włącza udawaną bramkę „Płatność testowa”, którą da się „opłacić”
  bez pieniędzy. Działa tylko przy `corepack pnpm dev` na komputerze. Na serwerze w trybie
  produkcyjnym sklep z tą flagą w ogóle nie wystartuje i pokaże w logu, co usunąć. Usuń z `.env`
  linię `PLATNOSCI_TESTOWE=1` (sam `PLATNOSCI_TESTOWE_SEKRET` niczego nie włącza).
- **`STRIPE_SECRET_KEY` bez `STRIPE_WEBHOOK_SECRET`.** Stripe się wtedy nie włączy, a
  `sprawdz-wdrozenie` pokaże błąd.
- **Klucze w repozytorium albo na zrzutach ekranu.** Klucze są tylko w `.env`.

## 6. Pierwsze uruchomienie Stripe: lista 12 kroków

Ta lista zbiera części 2–4 w kolejności, w jakiej je robisz na serwerze, z kluczami testowymi.
Odhaczaj po kolei. Przy każdym kroku jest to, co masz zobaczyć.

1. **Przelew działa.** Sklep stoi pod Twoją domeną z `https://`, a próbne zamówienie przelewem
   przeszło ([PIERWSZE-KROKI.md](PIERWSZE-KROKI.md#9-próba-generalna), krok 9). Bez tego trudno
   odróżnić błąd Stripe od błędu sklepu.
2. **Konto Stripe w trybie testowym.** W panelu Stripe widać napis „Test mode” albo „Sandbox”.
3. **Metody płatności.** Cards, BLIK i Przelewy24 włączone (Settings → Payment methods).
4. **Klucz tajny.** `STRIPE_SECRET_KEY=sk_test_…` w `.env` na serwerze.
5. **Punkt odbioru webhooka.** Adres `https://twoj-sklep.pl/api/platnosci/stripe/webhook`, zdarzenia
   z „Your account”, format **„Snapshot”**.
6. **Siedem zdarzeń.** `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`,
   `refund.failed`, `charge.dispute.created`. Żadnych innych.
7. **Sekret webhooka.** `STRIPE_WEBHOOK_SECRET=whsec_…` z tego punktu odbioru w `.env`.
8. **Restart i sprawdzenie.**

   ```bash
   sudo systemctl restart sklep
   ```

   ```bash
   corepack pnpm sprawdz-wdrozenie
   ```

   (drugą komendę na koncie `sklep`, w `/srv/sklep`). Oczekiwane: brak błędów, jedno ostrzeżenie
   „Klucz Stripe jest testowy (sk_test_)”. Błąd o brakującym kluczu znaczy, że w `.env` jest tylko
   jeden z dwóch.
9. **Panel i formularz.** Na pulpicie punkt „Płatności online (Stripe)” jest gotowy, a w formularzu
   zamówienia pojawia się „Karta, BLIK lub Przelewy24”.
10. **Zamówienie testowe.** Zapłać kartą `4242 4242 4242 4242`. Po powrocie do sklepu stan zmienia się
    na „opłacone” w kilka sekund, klient dostaje e-mail o przyjęciu płatności, a Ty „Nowe zamówienie”.
    Nie zmienia się: tabela kodów odpowiedzi na końcu części 2.
11. **Webhook w panelu Stripe.** Przy punkcie odbioru zdarzenia z tej płatności mają kod 200.
12. **Przerwana płatność.** Złóż drugie zamówienie, na stronie Stripe wróć do sklepu bez płacenia.
    Strona zamówienia pokazuje „Zapłać teraz” i prowadzi do tej samej płatności. Nie płać: zamówienie
    zostanie anulowane, gdy płatność wygaśnie (zwykle po 24 godzinach), a klient dostanie e-mail.

Prawdziwe pieniądze włączasz dopiero potem, według części 4.

## 7. Czego nikt nie sprawdził na prawdziwych kluczach

Stan na 14 grudnia 2026 r. Kod Stripe w sklepie ma testy automatyczne: sprawdzają podpis, kwotę,
walutę, powtórzone i równoległe zdarzenia, płatność po anulowaniu, powrót do płatności, zwroty,
spory, drugą wpłatę, format „Thin” i zamykanie strony płatności przy anulowaniu. Testy
podpisują zdarzenia same, na komputerze, a odpowiedzi API Stripe zastępują atrapami. **Nikt jeszcze nie połączył tego sklepu z kontem Stripe**,
ani testowym, ani produkcyjnym. Niesprawdzone są więc:

- cała lista 12 kroków z części 6, w tym wygląd i nazwy ekranów w panelu Stripe (Stripe je zmienia;
  ta instrukcja może się rozjechać z tym, co widzisz);
- to, że zdarzenia w formacie „Snapshot” mają dokładnie te pola, które czyta sklep. Opis formatu
  „Thin” wynika z dokumentacji Stripe i z czytania kodu, nie z próby;
- działanie na wersji API innej niż `2025-08-27.basil`, gdyby panel Stripe nie pozwolił jej wybrać
  przy punkcie odbioru;
- prawdziwe zdarzenia zwrotu, nieudanego zwrotu i sporu (`charge.refunded`, `refund.failed`,
  `charge.dispute.created`) oraz zamykanie strony płatności (wygaszanie sesji) na koncie Stripe;
- BLIK i Przelewy24 przez Stripe, także płatności, które Stripe potwierdza z opóźnieniem
  (`async_payment_succeeded`);
- wygaśnięcie płatności po 24 godzinach i automatyczne anulowanie zamówienia;
- `corepack pnpm stripe-webhooks` (Stripe CLI) na komputerze;
- najmniejsza kwota, jaką Stripe przyjmie w złotówkach. Bardzo tanie zamówienie może zostać
  odrzucone przez Stripe; sprawdź minimum w dokumentacji Stripe;
- prawdziwa płatność i zwrot w trybie produkcyjnym (część 4, krok 7).

Jeśli przejdziesz tę drogę, daj znać autorom szablonu, co działało, a co wyglądało inaczej.
