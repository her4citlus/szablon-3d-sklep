# Zmiany w szablonie sklepu

Ten plik opisuje zmiany między wersjami szablonu. Układ według
[Keep a Changelog](https://keepachangelog.com/pl/1.1.0/), numery wersji według
[Semantic Versioning](https://semver.org/lang/pl/). Najnowsze zmiany są na górze.

Przed każdą aktualizacją przeczytaj część „Uwagi przy aktualizacji” wersji, na którą przechodzisz.
Jak aktualizować: [docs/WDROZENIE.md](docs/WDROZENIE.md#aktualizacja-sklepu).

## [Niewydane]

### Uwagi przy aktualizacji

- **Najpierw kopia:** `corepack pnpm backup` (przy zatrzymanym sklepie).
- **Po wgraniu nowego kodu uruchom `corepack pnpm aktualizuj`**, zanim uruchomisz sklep (także
  na komputerze, przed `corepack pnpm dev`). To nowa nazwa komendy; dawna `baza:aktualizuj` robi to
  samo. Ta wersja dodaje kilka tabel i kolumn (opinie, kody, zapytania o druk, stan szpul, napisy,
  przerwa, nowe pola ustawień i zamówień). Komenda zrobi kopię bazy, rozpozna bazę z wcześniejszej
  wersji, przyjmie ją bez ruszania danych i skończy się zdaniem „Gotowe. Baza sklepu jest
  aktualna…”. Wystarczy jedno uruchomienie.
- **Sprawy „Płatność do sprawdzenia”**: przy aktualizacji uruchom `corepack pnpm aktualizuj`. Komenda
  przeniesie dotychczasowy znacznik każdego zamówienia do nowej listy spraw (nic nie ginie; liczba
  przeniesionych jest w jej wypisie). Przeniesione sprawy są nierozstrzygnięte i zostaną na pulpicie,
  dopóki ich nie rozstrzygniesz ([docs/OBSLUGA-SKLEPU.md](docs/OBSLUGA-SKLEPU.md#płatność-do-sprawdzenia)).
- Bez tej komendy sklep **nie wystartuje**: napisze „Sklep nie wystartuje. Baza sklepu wymaga
  aktualizacji…” i poda komendę. W Dockerze kontener robi to sam przy starcie.
- Na serwerze z Caddy albo Nginx dopisz limit **21 MiB dla `/api/druk-z-pliku`**
  ([docs/WDROZENIE.md](docs/WDROZENIE.md#14-caddy-i-https)). Bez tego formularz druku z pliku i tak
  działa przy ogólnym limicie 40 MB, ale osobny, niższy limit lepiej chroni sklep.
- W Dockerze `docker-compose.yml` ma nowy wolumen `zapytania_o_druk`. Weź nowy plik compose
  i uruchom `docker compose up -d --build`.
- Przeczytaj nowy dokument [docs/OBSLUGA-SKLEPU.md](docs/OBSLUGA-SKLEPU.md): opisuje wszystkie nowe
  funkcje panelu.
- **Sklep pod `https://` wymaga w `.env` linii `ZAUFANE_PROXY`** (za Caddy albo Nginx: `1`). Bez niej
  nie wystartuje ([docs/WDROZENIE.md](docs/WDROZENIE.md#zaufane_proxy-skąd-sklep-bierze-adres-klienta)).
- Stripe: w punkcie odbioru webhooka zaznacz trzy nowe zdarzenia: `charge.refunded`,
  `refund.failed`, `charge.dispute.created`
  ([docs/PLATNOSCI-KROK-PO-KROKU.md](docs/PLATNOSCI-KROK-PO-KROKU.md#2-stripe-konto-i-tryb-testowy)).
- Baza przechodzi przy pierwszym starcie w tryb WAL: obok `dane/sklep.db` pojawią się
  `sklep.db-wal` i `sklep.db-shm`. Nie usuwaj ich; kopię rób przez `corepack pnpm backup`.

### Dodane

- Stan szpul filamentu: gramy przy kolorze, odejmowanie przy „Oznacz: w druku”, ostrzeżenia na
  pulpicie i samoczynne „chwilowo brak” (opcjonalnie).
- Własny napis na produkcie: pole dla klienta, limit znaków, dopłata, napis w zamówieniu, e-mailach,
  kolejce druku i CSV.
- Powiadomienia o nowych zamówieniach i wpłatach na kanał Discorda (adres webhooka w panelu,
  wiadomość próbna).
- Odnośnik „Śledź przesyłkę” dla InPost, DPD, DHL, Poczty Polskiej i ORLEN Paczki: w e-mailu,
  na stronie zamówienia, na koncie klienta i w panelu.
- Przerwa (urlop): pasek na stronie, data powrotu, opcjonalne wstrzymanie zamówień.
- Mapa witryny `/sitemap.xml`, wskazanie mapy w `robots.txt`, pełniejsze dane strukturalne,
  adresy kanoniczne, opisy kategorii, metadane do udostępniania.
- Opinie kupujących po wysłaniu zamówienia, z zatwierdzaniem w panelu, odpowiedzią sklepu i średnią
  oceną na stronie produktu.
- Kody na darmową dostawę (Sprzedaż → Kody rabatowe) z datami ważności, limitem użyć, minimalną
  wartością i wyborem dostaw.
- Druk z pliku klienta: strona `/druk-z-pliku` z formularzem (STL i 3MF do 20 MB), zapytania
  w panelu, pobieranie pliku, wysyłka wyceny e-mailem, automatyczne porządki po 30 i 90 dniach.
- Licznik limitu sprzedaży bez firmy na pulpicie (kwartał, ostrzeżenie od 80%).
- Statystyki na pulpicie: najlepsze produkty i kolory za 30 i 90 dni, przychód z 6 miesięcy.
- Przycisk „Pobierz kopię zapasową” na pulpicie (sama baza, tylko administrator).
- „Rachunek do druku” w widoku zamówienia.
- Zakładka „Treści sklepu” w ustawieniach: hasło, podtytuł, „Jak to działa”, „O pracowni”, zasięg
  wysyłki, przełącznik wzmianek o druku z pliku.
- Termin wysyłki liczony z kolejki druku („Zamów dziś, wyślemy około …”), zapisany w zamówieniu jako
  „Obiecana wysyłka”.
- Płatności: sprawy „Płatność do sprawdzenia”, sekcja „Płatności online do sprawdzenia” na
  pulpicie, e-maile alarmowe do sprzedawcy (odrzucany webhook, niezgodna kwota, wpłata po
  anulowaniu), porządki co godzinę także bez ruchu w sklepie.
- Stripe: zwrot, nieudany zwrot i spór (chargeback) oraz możliwa druga wpłata po ręcznym opłaceniu
  dają sprawę „Płatność do sprawdzenia” i e-mail do sprzedawcy; stan zamówienia się nie zmienia.
- Sprawy płatności można rozstrzygać: w zamówieniu tabela wszystkich spraw (powód, kwota, data, id
  płatności), w sprawie pole „Rozstrzygnięta” i notatka; data i autor wpisują się same. Lista
  zamówień ma skrót „Płatność do sprawdzenia”, a menu Sprzedaż → Płatności do sprawdzenia.
  Rozstrzygnięcie nie zmienia stanu zamówienia ani płatności.
- Druk z pliku: granica 2 GB na pliki zapytań (formularz odmawia, sprzedawca dostaje e-mail),
  porządki usuwają pliki bez zapytania.
- Kreator pierwszego uruchomienia `corepack pnpm pierwszy-start`.
- `corepack pnpm seed porzadki` (podgląd) i `corepack pnpm seed porzadki usun`: usuwają nieużywane
  kopie zdjęć i modeli pokazowych po starszych seedach
  ([docs/OBSLUGA-SKLEPU.md](docs/OBSLUGA-SKLEPU.md#porządki-po-zdjęciach-pokazowych)).
- Obraz Dockera i `docker-compose.yml` z Caddy (niesprawdzone na żywo).
- Dokumenty: [docs/OBSLUGA-SKLEPU.md](docs/OBSLUGA-SKLEPU.md), lista 12 kroków pierwszego
  uruchomienia Stripe, testy przeglądarkowe dodatkowe w [docs/TESTY.md](docs/TESTY.md).

### Zmienione

- Zmiany w bazie przy aktualizacjach robią teraz wersjonowane migracje (`src/migrations`), jedną
  komendą `corepack pnpm aktualizuj`: kopia bazy przed pierwszą zmianą, tylko zaległe zmiany, bez
  pytań i bez „uruchom jeszcze raz”. Pozwala to w przyszłych wersjach bezpiecznie przenosić dane
  (np. przy zmianie nazwy pola). Tryb `dev` nie zmienia już bazy sam.
- Sklep sprawdza przy starcie, czy baza ma wszystkie zmiany tej wersji, i bez nich nie startuje.
  To samo pokazuje `corepack pnpm sprawdz-wdrozenie` (pozycja „Baza: migracje”).

- `corepack pnpm backup` obejmuje też pliki klientów z `dane/zapytania-o-druk` i je odtwarza.
- Baza SQLite w trybie WAL, sklep czeka do 5 sekund na zajętą bazę. Kopia zapasowa nie blokuje
  sklepu, a odtwarzanie przenosi pliki `-wal` i `-shm` razem z poprzednią bazą.
- Zdjęcia i modele 3D wysyłane z nagłówkiem pamięci podręcznej (doba), miniatury trzymane dobę.
- Stripe: jawna wersja API `2025-08-27.basil`. Anulowanie zamówienia i ręczne „Oznacz jako
  opłacone” zamykają otwartą stronę płatności w Stripe.
- Formularz druku z pliku działa tylko przy obu przełącznikach: „Druk z pliku → Przyjmuję
  zapytania” i „Treści sklepu → Przyjmuję druk z pliku klienta”.
- Publiczne API: najwyżej 100 wyników na stronę i głębokość relacji 2; imię i nazwisko oraz pola
  adresu do 200 znaków; najwyżej 20 adresów na koncie klienta.
- Bramka B3 jest czerwona przy każdym pominiętym teście spoza jawnej listy wyjątków
  i najpierw sprawdza własną ocenę testami.
- Zdjęcie produktu pokazuje się pod modelem 3D, zanim model się wczyta.
- Panel: daty po polsku we wszystkich polach i kolumnach („17 gru 2026, 22:35”, „17.12.2026”), zegar
  24-godzinny, kalendarz od poniedziałku. Puste komórki list pokazują „—” albo słowo („bez limitu”,
  „bez końca”, „od razu”) zamiast „<Limit użyć: brak>”.
- Panel: „E-mail klienta”, „Stan” zamiast „Status”, „Wszystkie produkty”, podpowiedzi wyszukiwarki
  małymi literami, rozmiar pliku „53 KB, model 3D (GLB)”, tak/nie zwykłą czcionką, bez opisu całej
  listy na ekranie jednego dokumentu, dostawa na rachunku „1 szt.”.
- Lista „Zanim wpuścisz klientów” mówi po ludzku; nazwy zmiennych z `.env` są w dopisku
  „Technicznie:” na końcu punktu. Punkt „Reverse proxy (ZAUFANE_PROXY)” nazywa się teraz „Serwer
  pośredniczący (proxy)”.
- Wyszukiwarka sklepu szuka też w adresie produktu („hex” znajduje „Brelok Heks”).

### Naprawione

- Przeglądarka nie zgłasza już błędu 404 dla `/favicon.ico` w panelu (np. na pulpicie): adres
  prowadzi do ikony sklepu.
- Płatności online nie giną po cichu: zły sekret webhooka, niezgodna kwota i brak odpowiedzi
  operatora zostawiają ślad w panelu i e-mail do sprzedawcy.
- Webhook Stripe w formacie „Thin” daje 400 i e-mail z podpowiedzią zamiast powtarzanego błędu 500;
  płatności spoza sklepu (np. linki do płatności) dostają 200 zamiast 404.
- Sklep za proxy bez `ZAUFANE_PROXY` nie startuje już z jednym licznikiem prób dla wszystkich klientów.
- Zamówienie, którego składanie przerwał błąd, nie zostaje w bazie w połowie.
- Ceny dostaw w formularzu zamówienia uwzględniają kod na darmową dostawę i próg darmowej dostawy
  (wcześniej pokazywały pełną cenę, choć podsumowanie liczyło 0 zł).
- `corepack pnpm seed` nie dokłada już kopii zdjęć i modeli przy kolejnym uruchomieniu.
- Poprawki polskich tekstów wtyczki sklepu w panelu (np. „E-mail klienta”) nie giną po jej
  włączeniu.
- Telefon: daty w pasku dokumentu panelu łamią się zamiast znikać za krawędzią; „Śledź przesyłkę”
  stoi przy numerze przesyłki; „Motyw nocny” w stopce w jednym wierszu.
- Rok w numerze zamówienia liczony według czasu w Polsce.
- Poczta ma limity czasu; nieudany e-mail do klienta zostawia wpis w historii zamówienia.
- `baza:aktualizuj` nie wywraca się na starych tabelach i powtórzonym indeksie.
- `robots.txt` wpuszcza zdjęcia produktów, a kopia na komputerze jest zakryta przed wyszukiwarkami.
- Historię wersji i szkice produktów oraz wariantów (`/api/…/versions`) czyta tylko administrator;
  wcześniej mogło je czytać każde konto klienta.
- Stripe: id zamówienia sklep bierze tylko z metadanych sesji, które ustawia sam. Płatność z linku
  do płatności (Payment Link) z cudzym numerem w adresie nie przypnie się już do zamówienia
  (opłacenie, znacznik zwrotu lub sporu, e-mail do sprzedawcy).
- E-mail o zwrocie, sporze albo niezgodnej kwocie nie ginie, gdy pierwsza próba obsługi webhooka
  się nie uda — wychodzi przy ponowieniu, dokładnie raz.
- Ostrzeżenia o odrzucanym podpisie i o złym formacie webhooka liczą się osobno: zmyślone żądanie
  nie wycisza już ostrzeżenia o formacie „Thin”.
- Kwoty w groszach (koszt dostawy, kody rabatowe, wyceny zapytań o druk, kwoty w Ustawieniach)
  wysłane przez API jako tekst, np. „1 234,50”, są odrzucane zamiast zapisu 1 grosza. Dotyczy to
  także pól kwoty w blokach (pole typu `blocks`).
- Zamówienie pamiętało tylko jedną „płatność do sprawdzenia”: nowa sprawa (np. spór po zwrocie)
  zastępowała starszą, a te same zdarzenia na przemian (A, B, A) za każdym razem wysyłały e-mail.
  Teraz każda sprawa to osobny wpis z unikalnym kluczem w bazie: nic nie ginie, powtórka nie daje
  drugiego wpisu ani e-maila.
- `corepack pnpm aktualizuj` przyjmuje bazę sprzed migracji także wtedy, gdy wersja ma migracje
  po bazowej: dopasowuje ją do schematu migracji bazowej, a dalsze zmiany robią migracje.

## [1.0.0] - 2026-12-14

Stan bazowy szablonu: pierwsza wersja z numerem, sprzed funkcji z części „Niewydane”. Nie była
publikowana.

### Dodane

- Katalog z kategoriami, wyszukiwarką i filtrami; strona produktu ze zdjęciami dla każdego koloru
  i modelem 3D (GLB).
- Warianty: kolor filamentu i rozmiar z dopłatą, cena liczona przez serwer.
- Koszyk, zamówienie bez konta albo z kontem klienta, reset hasła.
- Płatność przelewem lub BLIK-iem na telefon i przez Stripe (karta, BLIK, Przelewy24), powrót do
  przerwanej płatności.
- Dostawy z cenami, paczkomat, odbiór osobisty, darmowa dostawa od kwoty.
- Panel po polsku: pulpit „Dziś”, kolejka druku, zmiana stanu zamówienia przyciskami, e-maile do
  klienta i sprzedawcy, eksport CSV.
- Regulamin, polityka prywatności, zwroty i kontakt z danymi z ustawień (wzory, nie porada prawna).
- Kopie zapasowe `corepack pnpm backup`, aktualizacja bazy `corepack pnpm baza:aktualizuj`,
  sprawdzenie konfiguracji `corepack pnpm sprawdz-wdrozenie`.

Kod i porównania wersji: [github.com/her4citlus/szablon-3d-sklep](https://github.com/her4citlus/szablon-3d-sklep).
