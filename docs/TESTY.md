# Testy i bramki — kontrakt witryny

Ten plik jest umową między witryną a bramkami z `docs/BRAMKI.md`. Witryna ma zapewnić trasy, identyfikatory
i nazwy pól opisane niżej; testy przeglądarkowe w `tests/e2e/` szukają wyłącznie ich. Progi bramek są w
`docs/BRAMKI.md` i tu się ich nie zmienia.

> **Bramek i testów przeglądarkowych nie uruchamiaj na sklepie z prawdziwymi danymi.** Bramki B2,
> B4 i B6 oraz testy dodatkowe stawiają serwer na Twojej bazie `dane/sklep.db`, składają w niej
> zamówienia testowe (nie da się ich usunąć), zakładają konta i na chwilę podmieniają dane do
> przelewu. Uruchamiaj je na osobnej kopii kodu z bazą pokazową (`corepack pnpm seed`). Same testy
> integracyjne (`test:int`) pracują na kopii bazy i nie zmieniają `dane/sklep.db`.

## Testy integracyjne (`test:int`)

Około 1000 testów w `tests/int/**/*.int.spec.ts` (vitest). Nie potrzebują przeglądarki ani serwera.
Przed pierwszym przebiegiem baza musi mieć aktualny schemat i dane pokazowe:

```powershell
corepack pnpm aktualizuj
```

```powershell
corepack pnpm seed
```

`aktualizuj` kończy się zdaniem `Gotowe. Baza sklepu jest aktualna` za pierwszym razem
(docs/WDROZENIE.md, „Co robi `aktualizuj`”). Potem:

```powershell
corepack pnpm test:int
```

Przebieg trwa około 10 minut. Gdy się uda, na końcu jest `Test Files … passed` i `Tests … passed`
bez `failed` i bez `skipped`. Bez `dane/sklep.db` testy kończą się od razu błędem „Brak dane/sklep.db
— uruchom najpierw `corepack pnpm aktualizuj` i `corepack pnpm seed`”, a gdy baza ma zaległe
migracje — błędem „Baza sklepu wymaga aktualizacji” z tą samą komendą. Gdy plik testów nie wczyta
się (np. po nieudanym `aktualizuj`), jego testy vitest liczy jako pominięte (`skipped`), a cały przebieg kończy się
kodem 1: najpierw napraw bazę, potem uruchom testy ponownie.

Testy pracują na kopii bazy w katalogu tymczasowym (`tests/helpers/bazaTestowa.ts`), z
`PLATNOSCI_TESTOWE=1` i `ZAUFANE_PROXY=1` ustawionymi w `vitest.config.mts`. E-maile nie wychodzą:
ich treść jest w wyjściu testów. Jeden plik testów: `corepack pnpm test:sklep` albo
`corepack pnpm test:int tests/int/seo.int.spec.ts`.

### Test dryfu schematu i aktualizacji bazy

`tests/int/baza/migracje.int.spec.ts` (część `test:int`, około 2,5 minuty, każde uruchomienie
`aktualizuj` to osobny proces `payload run` na pliku w katalogu tymczasowym systemu):

- **dryf**: pusta baza po samych migracjach z `src/migrations` ma schemat identyczny z tym, którego
  wymaga kod (porównanie z bazą utworzoną trybem „push” z kodu, `tests/helpers/bazaZPush.ts`).
  Czerwony, gdy ktoś zmieni kolekcję i nie doda migracji — naprawa: `corepack pnpm migracja:nowa
  <nazwa> --skip-empty` (docs/WDROZENIE.md, „Nowa migracja”);
- `src/migrations/index.ts` wymienia każdy plik migracji, a każda ma zapis schematu `.json`;
- pierwsze uruchomienie `aktualizuj` kończy się kodem 0, drugie niczego nie zmienia i nie robi kopii;
- baza sprzed migracji (push) zostaje przyjęta: dane w `users`, `products`, `orders` bez zmian,
  migracja bazowa oznaczona, jest kopia `-przed-aktualizacja-`;
- baza ze starszym schematem (brak tabeli i kolumny, stare tabele z danymi): bez
  `przenies-stare-tabele` kod 1 i baza nietknięta, ze zgodą dane zostają, stara tabela w archiwum.

Szybko, bez całego `test:int`: `corepack pnpm test:int tests/int/baza/migracje.int.spec.ts`.
Czyste funkcje (rodzaj bazy, zaległe migracje, odczyt dla strażnika startu) sprawdza
`tests/int/baza/stanMigracji.int.spec.ts`.

Testy skryptów z `narzedzia/` (bramka B7, ocena B3, kopia zapasowa) uruchamia osobno:

```powershell
corepack pnpm test:narzedzia
```

## Testy przeglądarkowe dodatkowe (poza bramkami)

Konfiguracja `playwright.dodatkowe.config.ts`, pliki `tests/e2e/dodatkowe/*.spec.ts`: konto klienta,
błędy formularza zamówienia, nieważny odnośnik do nowego hasła (`reset-niewazny`), powrót z
przerwanej płatności (`powrot-do-koszyka`, `sprobuj-ponownie`), obsługa zamówienia przelewem, cena
i anulowanie w panelu. Nie należą do `corepack pnpm bramki`.

Wymagają serwera dev z dostawcą `testowy`, uruchomionego przez Ciebie, na bazie po `corepack pnpm seed`.
Przykład na porcie 3220 (PowerShell, pierwsze okno):

```powershell
$env:PLATNOSCI_TESTOWE="1"; $env:NEXT_PUBLIC_SERVER_URL="http://localhost:3220"; corepack pnpm dev -p 3220
```

Drugie okno, gdy w pierwszym pojawi się `Ready`:

```powershell
$env:E2E_BAZA_URL="http://localhost:3220"; corepack pnpm exec playwright test --config=playwright.dodatkowe.config.ts
```

- `NEXT_PUBLIC_SERVER_URL` serwera musi być równy `E2E_BAZA_URL`: udawana bramka płatności odsyła
  klienta pod adres sklepu.
- Każdy przebieg na świeżo uruchomionym serwerze. Limity prób liczy pamięć serwera (z jednego
  adresu: 5 rejestracji na godzinę, 10 logowań na 15 minut, 20 koszyków na godzinę), a jeden przebieg
  zużywa ok. 11 koszyków.
- Administrator loguje się raz w `globalSetup`. Dane do przelewu i cenę produktu testy przywracają
  same; konta i zamówienia z adresami `@example.com` zostają w bazie.
- Dwa testy opisują znane błędy: `panel-cena.spec.ts` ma `test.fail` (pole ceny zapisuje kwotę
  pośrednią; test „przechodzi”, dopóki błąd jest), a test wyścigu koszyka w `konto.spec.ts` ma
  `test.fixme` (jest pomijany). Po naprawie błędu zdejmij te oznaczenia.
- Wynik: lista w konsoli, raport HTML w `playwright-report/dodatkowe`.

## Jak uruchamiać bramki

| Komenda | Co robi |
|---|---|
| `corepack pnpm bramki` | wszystkie bramki po kolei, tabela w konsoli i `narzedzia/_robocze/bramki.json` |
| `corepack pnpm bramki --tylko B1,B7` | tylko wybrane (prefiks: `B3` = `B3` i `B3-gitleaks`) |
| `corepack pnpm bramki --plan` | wypisuje, co by uruchomił, nic nie robi |
| `corepack pnpm bramki --b2-na-produkcji` | B2 na buildzie produkcyjnym zamiast na serwerze dev (gdy dostawca `testowy` da się tam włączyć) |
| `corepack pnpm antyslop` | sama bramka B7 (`--json` dla maszyn) |
| `corepack pnpm test:narzedzia` | testy skryptu B7 na przykładach `narzedzia/testy/przyklady/{dobry,zly}`, oceny B3 i kopii zapasowej |
| `corepack pnpm exec playwright test --project=B4` | jeden projekt Playwright na już działającym serwerze (`E2E_BAZA_URL`, domyślnie `http://localhost:3210`) |

Logi każdej bramki: `narzedzia/_robocze/bramki-logi/<bramka>.log`; raporty: `playwright-report/`,
`narzedzia/_robocze/playwright-<bramka>.json`, `vitest.json`, `gitleaks.json`, `antyslop.json`.

Zasady skryptu `narzedzia/bramki.mjs`:

- każda bramka liczy się osobno, czerwona nie przerywa reszty; kod wyjścia 0 tylko przy wszystkich zielonych;
- **brak testów = czerwona** (0 testów w raporcie, pominięty test albo brak raportu);
- B3: pominięty test (`skip`, `todo`, warunek w trakcie, test z pliku, który się nie wczytał) czerwieni
  bramkę, chyba że jest na liście `WYJATKI_POMINIETYCH` w `narzedzia/lib/ocena-b3.mjs` (plik, pełna
  nazwa testu i uzasadnienie). Lista jest dziś pusta: wszystkie 999 testów się wykonuje. Pozycję
  dopisuje się tylko dla testu celowo warunkowego, nigdy po to, żeby ukryć błąd. Wyjątek, którego
  test już się wykonuje, skrypt wypisuje jako „nieaktualny wyjątek”;
- stany: `zielona`, `czerwona`, `brak` (narzędzie niezainstalowane — liczy się jak czerwona);
- serwer startuje sam na porcie 3210 i zatrzymuje **tylko własny proces** po PID (z drzewem potomków).
  Gdy port 3210 jest zajęty, bramki przeglądarkowe są czerwone z powodem „port zajęty” — cudzych serwerów nie rusza;
- fazy: najpierw build produkcyjny (`corepack pnpm start`) dla B4, B5, B6, potem serwer dev (`corepack pnpm dev`)
  dla B2, bo dostawca `testowy` przy `NODE_ENV=production` się nie rejestruje (`docs/PLATNOSCI.md`);
  skrypt sam ustawia serwerowi produkcyjnemu `PROBA_PRODUKCJI_LOKALNIE=1` (inaczej `next start` pod adresem
  localhost odmawia startu) i `PLATNOSCI_TESTOWE=0` (flaga z lokalnego `.env` zatrzymałaby start produkcyjny),
  a serwerowi dev `PLATNOSCI_TESTOWE=1` (bez tej flagi dostawcy `testowy` nie ma);
- przed B2 baza musi mieć dane z `corepack pnpm seed` (8 produktów, konto administratora z `.env`).

| Bramka | Co uruchamia | Zielona, gdy |
|---|---|---|
| B1 | `typecheck`, `lint`, `build` (wszystkie trzy, nawet gdy pierwszy padnie) | każdy kod wyjścia 0 |
| B3 | testy oceny B3 (`narzedzia/testy/ocena-b3.test.mjs`), potem `vitest` na `tests/int/**/*.int.spec.ts` | testy oceny zielone, ≥ 1 test, 0 nieudanych, każdy plik testów się wczytał, kod wyjścia 0 i **0 pominiętych** poza jawną listą wyjątków |
| B3-gitleaks | `gitleaks git` (historia repozytorium; `.env` nie jest w gicie) | 0 znalezisk; brak programu = `brak` |
| B7 | testy skryptu, potem `narzedzia/antyslop.mjs` | testy skryptu zielone i 0 błędów (ostrzeżenia nie blokują) |
| B4 | Playwright, projekt `B4` (1440×900), build produkcyjny | 0 usterek axe `serious`/`critical` + test klawiatury |
| B5 | Playwright, projekt `B5` (telefon), build produkcyjny | mediana LCP < 2,5 s i CLS < 0,1 |
| B6 | Playwright, projekt `B6` (375/768/1440), build produkcyjny | brak poziomego przewijania, czysta konsola i sieć |
| B2 | Playwright, projekty `B2-telefon` (375×812) i `B2-ekran` (1440×900), serwer dev | oba przebiegi zakupu na obu ekranach |

Przeglądarka: systemowy Chrome (`channel: 'chrome'`). Przeglądarek Playwright nie pobieramy.
Testy nie mają ponowień (`retries: 0`) — bramka ma przechodzić za pierwszym razem.

## Trasy

| Trasa | Strona |
|---|---|
| `/` | strona główna |
| `/sklep` | katalog; filtry w parametrach adresu, np. `/sklep?kategoria=na-biurko` |
| `/produkt/[slug]` | produkt, np. `/produkt/wazon-spirala` |
| `/zamowienie` | formularz zamówienia (z koszykiem) |
| `/zamowienie/[id]?token=…` | potwierdzenie; `[id]` = identyfikator dokumentu zamówienia w bazie (ten sam, co w `/admin/collections/orders/[id]`) |
| `/zamowienie/[id]?token=…&anulowano=1` | powrót z bramki bez płacenia (adres anulowania przekazywany dostawcy); przy płatności online, która czeka, strona prosi o dokończenie płatności i pokazuje `zaplac-teraz` |
| `/logowanie`, `/rejestracja`, `/konto` | konto klienta (`/konto/zamowienia`, `/konto/adresy`) |
| `/zapomnialem-hasla` | prośba o odnośnik do nowego hasła |
| `/reset-hasla/[token]` | formularz nowego hasła; przy nieważnym, użytym albo wygasłym tokenie strona `reset-niewazny` (HTTP 200, bez 404) |
| `/reset-hasla?token=…` | ten sam odnośnik w innym zapisie: token w poprawnym formacie przekierowuje na `/reset-hasla/[token]`, każdy inny od razu pokazuje `reset-niewazny` |
| `/regulamin`, `/polityka-prywatnosci`, `/zwroty`, `/kontakt` | strony stałe |
| `/admin` | panel (Payload) |

Każda trasa zwraca HTTP < 400; testy zgłaszają inny kod jako „Trasa … zwraca HTTP …”.

## Identyfikatory testowe (`data-testid`)

| Identyfikator | Element i wymagania |
|---|---|
| `kafel-produktu` | link do produktu w katalogu i na stronie głównej; zawiera nazwę produktu (tekst), prowadzi do `/produkt/[slug]` |
| `probka-koloru` | `<button>` z `aria-label` = nazwa koloru (np. „Szałwia”) i `aria-pressed="true|false"`; Enter/Spacja wybiera |
| `wybor-rozmiaru` | `<button>` z tekstem rozmiaru (np. „24 cm”) i `aria-pressed` |
| `ilosc` | pole ilości (`<input>`, wartość domyślna `1`) |
| `cena-produktu` | cena wybranego wariantu, format „119,00 zł”; zmienia się po wyborze rozmiaru |
| `dodaj-do-koszyka` | główny przycisk produktu; osiągalny tabulatorem, z widocznym fokusem (outline albo box-shadow) |
| `koszyk-otworz` | przycisk otwierający szufladę; w środku `koszyk-licznik` |
| `koszyk-licznik` | liczba sztuk w koszyku (tekst, np. „1”) |
| `koszyk-szuflada` | kontener szuflady; widoczny po dodaniu produktu albo po kliknięciu `koszyk-otworz` |
| `koszyk-pozycja` | jedna pozycja koszyka; jej tekst zawiera nazwę produktu, nazwę koloru i rozmiar |
| `koszyk-suma` | suma koszyka (kwota w zł) |
| `do-zamowienia` | przycisk w szufladzie prowadzący do `/zamowienie` |
| `zamowienie-suma` | suma zamówienia z dostawą |
| `zloz-zamowienie` | przycisk wysyłający formularz |
| `numer-zamowienia` | na potwierdzeniu: numer zamówienia (niepusty tekst) |
| `status-zamowienia` | na potwierdzeniu: „opłacone” albo „czeka na płatność” (tekst po polsku, wielkość liter dowolna) |
| `instrukcja-przelewu` | na potwierdzeniu przy płatności `przelew`: dane do przelewu z kwotą w zł i tytułem zawierającym numer zamówienia |
| `zaplac-teraz` | na potwierdzeniu zamówienia, które czeka na płatność online: `<button>` „Zapłać teraz”; woła `POST /api/zamowienie/[id]/platnosc` z `{token}` i przenosi na tę samą sesję płatności (`docs/PLATNOSCI.md`, „Powrót do płatności”) |
| `powrot-do-koszyka` | na potwierdzeniu anulowanego zamówienia, gdy ta przeglądarka nadal trzyma zwolniony koszyk: komunikat, że rzeczy wróciły do koszyka |
| `sprobuj-ponownie` | link w `powrot-do-koszyka` prowadzący do `/zamowienie` |
| `reset-niewazny` | na stronie nieważnego odnośnika do nowego hasła: kontener z linkiem „Wyślij nowy odnośnik” (`/zapomnialem-hasla`) i „Zaloguj się” |
| `podglad-3d` | kontener modelu 3D na stronie produktu |
| `przelacznik-3d` | przełącznik „Zdjęcia \| 3D” |

Kwoty testy czytają wyrażeniem „cyfry, przecinek, dwie cyfry, zł” (spacje i twarde spacje w tysiącach są dozwolone).

## Formularz zamówienia (pola po atrybucie `name`)

`email`, `imie`, `nazwisko`, `telefon`, `ulica`, `kodPocztowy`, `miasto`,
`dostawa` (radio, `value` = klucz dostawy z `dane/sklep.json`: `paczkomat`, `kurier`, `odbior`),
`punktOdbioru` (tekst, wymagany przy `paczkomat`), `platnosc` (radio, `value` = identyfikator dostawcy:
`przelew`, `testowy`, …), `zgodaRegulamin` (checkbox), `uwagi` (pole tekstowe).

Pola mogą być ukryte do czasu wyboru dostawy, ale muszą istnieć w DOM, gdy test je wypełnia
(`punktOdbioru` — po zaznaczeniu `paczkomat`).

## Dane pokazowe, na których stoją testy

Z `dane/sklep.json` po `corepack pnpm seed`: 8 produktów; „Wazon Spirala” (`wazon-spirala`) 89,00 zł, kolory m.in.
„Szałwia”, rozmiar „24 cm” +30,00 zł (razem 119,00 zł); paczkomat 16,99 zł; kurier 19,99 zł; darmowa dostawa od
250,00 zł (testy jej nie przekraczają). Administrator: `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` z `.env`.

Zasiew celowo nie wpisuje danych do przelewu, a bez nich sklep nie oferuje płatności `przelew`. Build
produkcyjny nie ma też dostawcy `testowy`, więc bez przelewu `/zamowienie` pokazuje „Sklep chwilowo nie
przyjmuje zamówień”. Dlatego B2, B4 i B6 w `beforeAll` wpisują przez API (jako administrator) wyraźnie
fikcyjne dane do przelewu, a w `afterAll` przywracają poprzednie (`tests/e2e/pomocnicze/danePrzelewu.ts`).
Jeśli dane już są, testy ich nie zmieniają.

## Co sprawdza każdy test

**B2 `tests/e2e/zakup.spec.ts`** (oba ekrany):

1. *dostawca testowy*: `/sklep` → kafel „Wazon Spirala” → próbka „Szałwia” (`aria-pressed`) → rozmiar „24 cm”
   (cena 89,00 → 119,00 zł) → ilość 1 → do koszyka (licznik 1) → szuflada (1 pozycja z nazwą, kolorem, rozmiarem;
   suma 119,00 zł) → `/zamowienie` → dane, paczkomat `KRA01M`, płatność `testowy`, zgoda → suma 135,99 zł →
   złożenie → udawana bramka dostawcy `testowy` (`/api/platnosci/testowy/bramka`, przycisk „Zapłać”) →
   `/zamowienie/[id]?token=…` z numerem → status „opłacone” (strona odświeżana do 30 s, bo potwierdzenie
   przychodzi webhookiem) → logowanie do panelu → `GET /api/orders/[id]` jako admin zwraca to zamówienie z e-mailem
   klienta → widok `/admin/collections/orders/[id]` się otwiera.
2. *przerwana płatność*: ta sama ścieżka do udawanej bramki → odnośnik „Wróć do sklepu bez płacenia” →
   `/zamowienie/[id]?…anulowano=1` ze statusem „czeka na płatność” → `zaplac-teraz` → znowu bramka
   (ta sama sesja) → „Zapłać” → powrót na stronę tego samego zamówienia → status „opłacone”.
3. *przelew*: ta sama ścieżka z kurierem i płatnością `przelew` → status „czeka na płatność” →
   `instrukcja-przelewu` z kwotą 138,99 zł i numerem zamówienia.

Udawana bramka (`/api/platnosci/testowy/bramka`) ma przy czekającej transakcji przyciski „Zapłać”
i „Odrzuć płatność” oraz odnośnik „Wróć do sklepu bez płacenia” (adres anulowania z `anulowano=1`).
`powrot-do-koszyka`, `sprobuj-ponownie` i `reset-niewazny` nie mają testu w bramkach, tylko w testach
dodatkowych (`tests/e2e/dodatkowe/powrot-platnosci.spec.ts`, `reset-hasla.spec.ts`); logikę
sprawdzają też testy integracyjne (`tests/int/zamowienie-witryna.int.spec.ts`,
`tests/int/konto-reset.int.spec.ts`), a „Zapłać teraz” po stronie serwera —
`tests/int/zamowienie/ponownaPlatnosc.int.spec.ts`.

Formularz zamówienia pojawia się dopiero po hydratacji i wczytaniu koszyka (wcześniej szkielet z tekstem
„Wczytuję koszyk…”). Przed kliknięciem `zloz-zamowienie` test czeka, aż ten tekst zniknie, a przycisk nie ma
`disabled` (zdejmowane po hydratacji) ani `aria-disabled` (ustawiane w trakcie wysyłki).

Kolekcję zamówień w panelu można przestawić zmienną `E2E_KOLEKCJA_ZAMOWIEN` (domyślnie `orders`).

**B4 `tests/e2e/dostepnosc.spec.ts`**: axe-core z tagami `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`
na `/`, `/sklep`, `/produkt/wazon-spirala`, otwartej szufladzie koszyka i `/zamowienie` (z produktem w koszyku);
zero usterek `serious` i `critical` (komunikat wymienia regułę i selektory). Do tego klawiatura: Tab aż do próbki
„Szałwia” (max 80 kroków), widoczny fokus, Enter wybiera; Tab do `dodaj-do-koszyka`, widoczny fokus, Enter dodaje.

**B5 `tests/e2e/szybkosc.spec.ts`**: tylko build produkcyjny (`E2E_TRYB=produkcja`, ustawia go `bramki`).
Telefon 375×812, DPR 2; sieć: opóźnienie 150 ms, 1,6 Mb/s w dół, 750 kb/s w górę, pamięć podręczna wyłączona;
procesor 4× wolniej (throttling DevTools, czyli ostrzejszy niż symulowany w Lighthouse). Każda strona 3 razy
w świeżym kontekście, wynik = mediana. LCP i CLS z `PerformanceObserver` (`buffered`), CLS oknami sesji
(przerwa < 1 s, okno ≤ 5 s), odczyt 3 s po `load`, bez interakcji. Strony: `/` i `/produkt/wazon-spirala`.
Pomiary trafiają jako załącznik `pomiary.json` do raportu Playwright.

**B6 `tests/e2e/uklad.spec.ts`**: `/`, `/sklep`, `/produkt/wazon-spirala`, szuflada, `/zamowienie` przy szerokości
375, 768 i 1440 px: `scrollWidth` dokumentu ≤ szerokość okna (komunikat wymienia wystające elementy); zero
błędów konsoli, wyjątków strony, nieudanych żądań i odpowiedzi HTTP ≥ 400. Świadome wyjątki są w tablicy
`DOZWOLONE` na górze pliku (każdy z powodem): przerwane wstępne pobieranie RSC Nexta i kanał HMR serwera dev.

## B7: anty-slop (`narzedzia/antyslop.mjs`)

Przegląda `src/app/(app)/**`, `src/components/**` (pliki `.tsx/.ts/.jsx/.js/.mjs/.css/.scss`) i wszystkie
`*.css`/`*.scss` w `src/`; pomija `src/app/(payload)/**`, `src/components/ui/**` (jego istnienie = ostrzeżenie),
`node_modules`, `.next`. Konfiguracja: `narzedzia/antyslop.config.json`.

Błędy (kod wyjścia 1): gradienty (`linear/radial/conic-gradient`, `<linearGradient>`, klasy `bg-gradient-*`,
`bg-linear-*`, `from-*/via-*/to-*`), `text-shadow`, `backdrop-filter` i `filter: blur` (także klasy `blur-*`,
`backdrop-*`), emoji, „lorem ipsum”, więcej niż 2 rodziny czcionek (`next/font`, `geist`, `localFont`,
`font-family`, `--font-*` z nazwą, `fontFamily`), akcent (`var(--akcent)`, jego aliasy, klasy `*-akcent`,
surowe heksy akcentów) poza dozwolonymi miejscami.
Ostrzeżenia (kod 0): surowe heksy kolorów poza plikiem tokenów, animacje/przejścia innych właściwości niż
`opacity`/`transform` (także klasy `transition`, `transition-all`, `transition-colors`, `transition-shadow`).

**Umowa dla witryny w sprawie akcentu.** Kolory i definicja `--akcent` mieszkają w pliku tokenów:
`src/app/(app)/tokeny.css` albo `src/styles/tokeny.css`. Poza nim akcentu wolno użyć tylko w regułach CSS,
których selektor zawiera:

| Miejsce z KIERUNEK.md | Selektor |
|---|---|
| główny przycisk ekranu | `.przycisk-glowny` |
| licznik koszyka | `.koszyk-licznik` albo `[data-testid="koszyk-licznik"]` |
| obwódka wybranej próbki | `.probka` / `.probka-koloru` z `[aria-pressed="true"]` |
| aktywny filtr | `.filtr` z `[aria-pressed="true"]`, `[aria-current…]` albo `.aktywny` |
| jedna duża plama na stronę | `.plama-akcentu` |

W plikach `.tsx` akcentu nie używamy wcale (ani `var(--akcent)` w `style`, ani klasy `bg-akcent`); klasa CSS
z tabeli wyżej robi to za komponent. Zmiana tej listy = zmiana `antyslop.config.json`, a nie obejście w kodzie.
