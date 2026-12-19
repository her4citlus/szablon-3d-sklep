# Obsługa sklepu na co dzień

Ten plik opisuje pracę w panelu, gdy sklep już działa: zamówienia, wysyłki, filament, opinie,
kody, zapytania o druk z pliku, przerwy i kopie. Zakłada, że sklep jest ustawiony według
[PIERWSZE-KROKI.md](PIERWSZE-KROKI.md).

Panel otwierasz pod adresem `/admin` (na komputerze `http://localhost:3210/admin`, na serwerze
`https://twoj-sklep.pl/admin`). Menu po lewej ma cztery grupy:

| Grupa | Co w niej jest |
|---|---|
| Sprzedaż | Zamówienia, Klienci, Opinie, Kody rabatowe, Zapytania o druk |
| Katalog | Produkty, Kategorie, Filamenty i rozmiary, Typy wariantów, Modele 3D, Zdjęcia i pliki |
| Treść | Pytania |
| Ustawienia | Dostawy, Ustawienia sklepu |

**Ustawienia sklepu** to jedna strona z zakładkami: Sklep, Wygląd, Sprzedawca, Płatności, Zwroty
i dokumenty, Dostawa, Powiadomienia, Przerwa, Bez firmy, Druk z pliku, Treści sklepu. Po każdej
zmianie kliknij **Zapisz** na górze strony. Gdy się uda, panel pokaże komunikat o zapisaniu. Gdy
pole jest źle wypełnione, panel podświetli je na czerwono i napisze, co poprawić.

## Spis treści

- [Pulpit „Dziś”](#pulpit-dziś)
- [Zamówienie od wpłaty do wysyłki](#zamówienie-od-wpłaty-do-wysyłki)
- [Termin wysyłki z kolejki druku](#termin-wysyłki-z-kolejki-druku)
- [Rachunek do druku](#rachunek-do-druku)
- [Filament i stan szpul](#filament-i-stan-szpul)
- [Własny napis na produkcie](#własny-napis-na-produkcie)
- [Kody na darmową dostawę](#kody-na-darmową-dostawę)
- [Druk z pliku klienta](#druk-z-pliku-klienta)
- [Opinie kupujących](#opinie-kupujących)
- [Powiadomienia na Discordzie](#powiadomienia-na-discordzie)
- [Przerwa (urlop)](#przerwa-urlop)
- [Treści sklepu](#treści-sklepu)
- [Płatności, które trzeba sprawdzić](#płatności-które-trzeba-sprawdzić)
- [Sprzedaż bez firmy: licznik limitu](#sprzedaż-bez-firmy-licznik-limitu)
- [Statystyki sprzedaży](#statystyki-sprzedaży)
- [Kopia zapasowa z panelu](#kopia-zapasowa-z-panelu)
- [Mapa witryny i wyszukiwarki](#mapa-witryny-i-wyszukiwarki)
- [Porządki po zdjęciach pokazowych](#porządki-po-zdjęciach-pokazowych)
- [Czego nikt nie sprawdził na żywo](#czego-nikt-nie-sprawdził-na-żywo)

## Pulpit „Dziś”

Pulpit to pierwsza strona panelu. Pokazuje tylko to, co wymaga uwagi. Sekcje bez treści się
nie pojawiają, a kilka z nich (kolejka druku, filament, statystyki) widać dopiero po pierwszym
zamówieniu.

| Sekcja | Kiedy ją widać | Co zrobić |
|---|---|---|
| Zanim wpuścisz klientów | gdy czegoś brakuje w ustawieniach | kliknij odnośnik przy punkcie; dopisek „Technicznie:” na końcu punktu podaje nazwę ustawienia w pliku `.env` dla osoby, która stawia sklep |
| Przerwa jest włączona | gdy masz włączoną przerwę | wyłącz w Ustawienia sklepu → Przerwa |
| Kafelki: Czeka na płatność, Opłacone — do druku, W druku, Wysłane | zawsze | kliknij kafelek, żeby zobaczyć te zamówienia |
| Przychód z opłaconych zamówień | gdy są zamówienia | tylko do wglądu |
| Przychód w tym kwartale | gdy zaznaczysz sprzedaż bez firmy | część [Sprzedaż bez firmy](#sprzedaż-bez-firmy-licznik-limitu) |
| Zamówienia do obsłużenia | gdy coś czeka na Ciebie | otwórz zamówienie |
| Płatności do wyjaśnienia, Płatności online do sprawdzenia | gdy płatność wymaga decyzji | część [Płatności, które trzeba sprawdzić](#płatności-które-trzeba-sprawdzić) |
| Opinie do zatwierdzenia | gdy przyszła nowa opinia | część [Opinie kupujących](#opinie-kupujących) |
| Druk z pliku klienta | gdy przyjmujesz zapytania albo jakieś czeka | część [Druk z pliku klienta](#druk-z-pliku-klienta) |
| Kolejka druku | gdy są opłacone zamówienia | lista rzeczy do wydrukowania, z kolorem, rozmiarem i napisem |
| Filament | gdy kolor się kończy | część [Filament i stan szpul](#filament-i-stan-szpul) |
| Co się sprzedaje | gdy są opłacone zamówienia | część [Statystyki sprzedaży](#statystyki-sprzedaży) |
| Zamówienia do pliku | gdy są zamówienia | pobranie zamówień do arkusza (CSV) |
| Kopia zapasowa | zawsze, na dole | część [Kopia zapasowa z panelu](#kopia-zapasowa-z-panelu) |

## Zamówienie od wpłaty do wysyłki

Zamówienie ma jeden z pięciu stanów: **Czeka na płatność**, **Opłacone**, **W druku**,
**Wysłane**, **Anulowane**. Nad listą zamówień (Sprzedaż → Zamówienia) są filtry z tymi stanami.

Stan zmieniasz przyciskami na górze zamówienia:

1. **„Oznacz jako opłacone”** (tylko przy przelewie, gdy pieniądze są na koncie). Panel zapyta
   „Potwierdzasz, że wpłata … za … jest na koncie?”. Porównaj kwotę i tytuł z bankiem, potem kliknij
   „Tak, wpłata jest na koncie”. Klient dostaje e-mail. Tego kroku nie da się cofnąć. Płatności
   Stripe oznaczają się same.
2. **„Oznacz: w druku”**, gdy zaczynasz drukować. Bez pytania i bez e-maila do klienta. W tym momencie
   sklep odejmuje filament ze stanu szpul, jeśli go prowadzisz.
3. **„Oznacz jako wysłane”**. Pojawią się dwa pola:
   - **Przewoźnik**, np. InPost (panel podpowiada InPost, DPD, DHL, Poczta Polska, ORLEN Paczka);
   - **Numer przesyłki**: co najmniej 6 liter, cyfr lub myślników. Możesz go pominąć.

   Kliknij „Oznacz jako wysłane i powiadom klienta”. Klient dostaje e-mail „Zamówienie … zostało
   wysłane” z numerem przesyłki i odnośnikiem do formularza opinii. Wysłanego zamówienia nie da się
   już anulować ani poprawić w nim numeru przesyłki.
4. **„Anuluj zamówienie”**, potem „Tak, anuluj zamówienie”. Klient dostaje e-mail. Anulowanie w panelu
   nie zwraca pieniędzy: zwrot za płatność Stripe robisz w panelu Stripe, za przelew w swoim banku.
   Jeśli zamówienie czekało na płatność Stripe, sklep zamyka też stronę płatności w Stripe, żeby
   klient nie zapłacił za anulowane zamówienie.

Zamówienie przelewem bez wpłaty sklep anuluje sam po 7 dniach (zmienna `PRZELEW_DNI_NA_WPLATE`
w `.env`). Zamówienie opłacane online bez odpowiedzi operatora płatności ponad 25 godzin dostaje
sprawę „Płatność do sprawdzenia” (część [Płatności, które trzeba sprawdzić](#płatności-które-trzeba-sprawdzić)).
Porządki działają co godzinę, gdy sklep jest uruchomiony.

### Śledzenie przesyłki

Odnośnik „Śledź przesyłkę” sklep tworzy sam dla przewoźników: InPost (także Paczkomat), DPD, DHL,
Poczta Polska (także Pocztex i Envelo) i ORLEN Paczka. Przewoźnika rozpoznaje po nazwie z pola
„Przewoźnik”, a gdy jest puste, po nazwie sposobu dostawy. Dla innego przewoźnika (np. GLS) klient
widzi sam numer, bez odnośnika.

Klient widzi odnośnik w e-mailu o wysyłce, na stronie zamówienia (link z e-maila) i na swoim koncie.
Ty widzisz go w podsumowaniu zamówienia w panelu. Numer przesyłki jest też w pliku CSV.

**Sprawdź po pierwszej wysyłce**: kliknij odnośnik w panelu. Ma otworzyć stronę przewoźnika z Twoją
paczką. Jeśli przewoźnik zmienił adres strony śledzenia, odnośnik może prowadzić donikąd: wtedy
podaj klientowi numer w wiadomości i zgłoś to autorom szablonu.

### Zamówienia do arkusza (CSV)

Na liście zamówień kliknij „Pobierz zamówienia jako plik CSV” (to samo jest na pulpicie w sekcji
„Zamówienia do pliku”). Plik otworzysz w Excelu albo w Arkuszach Google: kolumny rozdziela średnik.
Plik ma dane osobowe klientów: nie wysyłaj go nikomu i usuń, gdy już niepotrzebny.

## Termin wysyłki z kolejki druku

Sklep może pokazywać klientowi przewidywany dzień wysyłki, liczony z tego, ile masz do wydrukowania.

1. Otwórz **Ustawienia sklepu → Treści sklepu**.
2. W polu **„Ile rzeczy drukujesz dziennie”** wpisz liczbę od 1 do 1000.
3. Zapisz.

Co zobaczysz: na stronie produktu i w formularzu zamówienia pojawi się zdanie „Zamów dziś, wyślemy
około …” z datą. Ta sama data trafia do e-maila po złożeniu zamówienia (przy przelewie z dopiskiem
„jeśli wpłata dotrze dziś”) i do zamówienia w panelu jako „Obiecana wysyłka”.

Jak sklep liczy: bierze sztuki z zamówień w stanie „Opłacone” (zamówień „W druku” już nie liczy),
dodaje sztuki nowego zamówienia i dzieli przez Twoją liczbę dziennie. Liczy tylko dni robocze, bez
sobót, niedziel i świąt ustawowych. Dzień złożenia zamówienia się nie liczy. Wynik nigdy nie jest
krótszy niż „od” z pola „Czas realizacji zamówienia (dni robocze)” w zakładce Sklep. Strony sklepu
odświeżają kolejkę raz na minutę.

Puste pole = zdania „Zamów dziś…” nie ma, a klient widzi tylko stały czas realizacji z zakładki Sklep.

Data to szacunek. Gdy kolejka rośnie szybciej, niż drukujesz, zmniejsz liczbę w tym polu.

## Rachunek do druku

W widoku zamówienia (poza anulowanym) kliknij **„Rachunek do druku”**. Otworzy się nowa karta
z rachunkiem: numer zamówienia, data sprzedaży, Twoje dane, dane kupującego, pozycje, dostawa
i kwota razem. Kliknij „Drukuj / zapisz jako PDF”. W oknie drukowania możesz wybrać drukarkę albo
„Zapisz jako PDF”.

Nad rachunkiem panel pokazuje uwagi, których nie ma na wydruku, np. brak Twojego imienia i nazwiska
albo adresu (uzupełnij w Ustawienia sklepu → Sprzedawca) albo to, że zamówienie nie jest opłacone.

To wzór rachunku, nie porada podatkowa. Sprawdź sam, czy i kiedy musisz go wystawiać.

## Filament i stan szpul

### Kolor chwilowo niedostępny

1. Otwórz **Katalog → Filamenty i rozmiary** i kliknij kolor.
2. W pasku po prawej zaznacz pole **„Dostępność”** (kolor chwilowo niedostępny).
3. Zapisz.

Co zobaczy klient: kolor nadal jest na stronie produktu, ale z dopiskiem „chwilowo brak” i nie da
się go wybrać. Sklep odrzuci też zamówienie z tym kolorem, gdyby był w czyimś koszyku. Na liście
kolorów w panelu kolumna pokazuje „Chwilowo brak” albo „Dostępny”. Gdy kupisz filament, odznacz pole.

### Stan szpul (opcjonalnie)

Możesz wpisać, ile gramów filamentu zostało. Wtedy sklep sam odejmuje zużycie i ostrzega, gdy kolor
się kończy.

1. W tym samym kolorze znajdź sekcję **„Stan szpul (opcjonalnie)”**.
2. Wpisz **„Zostało na szpulach (g)”**, np. `1800` dla dwóch prawie pełnych szpul.
3. **„Ostrzegaj poniżej (g)”**: domyślnie 200 g.
4. Jeśli chcesz, zaznacz **„Sam oznacz kolor jako chwilowo niedostępny, gdy zabraknie”**.
5. Zapisz.
6. W każdym produkcie, w zakładce **Druk 3D**, wpisz **„Waga (g)”** jednej sztuki. Bez wagi sklep nie
   wie, ile odjąć.

Jak to działa:

- sklep odejmuje filament, gdy klikniesz w zamówieniu „Oznacz: w druku”: waga produktu razy liczba
  sztuk, raz na zamówienie. W zamówieniu pojawi się sekcja „Filament odjęty ze stanu szpul”;
- anulowanie zamówienia nie oddaje filamentu. Jeśli nic nie wydrukowałeś, popraw stan ręcznie;
- kolor jest „wyczerpany”, gdy zostało mniej niż waga najlżejszego produktu w tym kolorze. Przy
  zaznaczonym przełączniku z punktu 4 sklep sam zaznacza „chwilowo brak”, a po uzupełnieniu stanu
  powyżej progu ostrzegania sam odznacza. Twojego ręcznego zaznaczenia nie rusza;
- na pulpicie sekcja **„Filament”** pokazuje kolory, które się kończą albo na które czekają opłacone
  zamówienia, z napisem „Brak”, „Nie wystarczy”, „Kończy się” albo „Wystarczy” i odnośnikiem
  „Uzupełnij stan”.

Puste pole „Zostało na szpulach” = sklep niczego nie liczy dla tego koloru.

## Własny napis na produkcie

Klient może dopisać tekst do wydruku, np. imię na breloku.

1. Otwórz produkt (**Katalog → Produkty**), zakładka **Druk 3D**, grupa **„Własny napis”**.
2. Zaznacz **„Klient może podać napis”**. Pojawią się kolejne pola:
   - **„Nazwa pola dla klienta”**, domyślnie „Twój napis”;
   - **„Najwięcej znaków”**: od 1 do 40, domyślnie 12;
   - **„Dopłata za napis”**: kwota za sztukę, np. `5,00`. Puste albo 0 = bez dopłaty;
   - **„Napis wymagany”**: zaznacz, gdy produktu nie da się kupić bez napisu.
3. Zapisz.

Co zobaczy klient: pole pod wyborem koloru z licznikiem znaków i informacją o dopłacie. Napis to jedna
linia zwykłego tekstu. Za długi albo z niedozwolonymi znakami sklep odrzuci z komunikatem. Cena
rośnie o dopłatę tylko wtedy, gdy klient wpisze napis. Ten sam produkt z innym napisem to osobna
pozycja w koszyku.

Gdzie zobaczysz napis: w zamówieniu w panelu („Napis: …”), w e-mailach, w kolejce druku na pulpicie
(osobny wiersz z numerem zamówienia) i w pliku CSV (kolumna „Napisy na wydrukach”). Powiadomienie na
Discordzie napisu nie zawiera.

Uwaga prawna: rzecz z napisem na życzenie klienta może nie podlegać zwrotowi, ale tylko wtedy, gdy
klient wie o tym przed zakupem. Opisz to w produkcie i skonsultuj z prawnikiem.

## Kody na darmową dostawę

Kod zeruje tylko koszt dostawy. Kodów obniżających ceny produktów sklep celowo nie ma: przy obniżce
trzeba by pokazywać najniższą cenę z ostatnich 30 dni.

1. Otwórz **Sprzedaż → Kody rabatowe** i kliknij „Stwórz nowy”.
2. Wypełnij:
   - **„Kod”**: wielkie litery i cyfry, 4–20 znaków, np. `DISCORD2026`. Klient może wpisać go małymi
     literami;
   - **„Opis dla Ciebie”**: notatka, klient jej nie widzi;
   - **„Ważny od”** i **„Ważny do”**: puste = od razu i bez końca;
   - **„Limit użyć”**: puste = bez limitu;
   - **„Minimalna wartość produktów”**: puste = każdy koszyk;
   - **„Tylko dla tych sposobów dostawy”**: puste = każda dostawa.
3. Zostaw zaznaczone **„Kod działa”** (pasek po prawej) i zapisz.

Co zobaczy klient: w formularzu zamówienia przycisk „Mam kod na darmową dostawę”, pole na kod
i „Zastosuj”. Po przyjęciu: „Kod …: darmowa dostawa.” Gdy kod nie działa, klient widzi zawsze ten sam
komunikat, bez względu na to, czy kod wygasł, wyczerpał się, czy nie istnieje. Z jednego adresu
internetowego można sprawdzić 10 kodów w ciągu 10 minut.

Przy sposobach dostawy objętych kodem formularz pokazuje przekreśloną cenę i „0,00 zł”, tak samo jak
przy darmowej dostawie od progu wartości zamówienia.

Pole **„Użyto”** liczy sklep. Użycie liczy się przy złożeniu zamówienia, a wraca, gdy nieopłacone
zamówienie zostanie anulowane (także automatycznie). Żeby od razu wyłączyć kod, odznacz „Kod działa”.

Kod i ulgę widać w zamówieniu, w e-mailu do klienta i w CSV (kolumny „Kod na darmową dostawę” i „Ulga
na dostawie (zł)”).

## Druk z pliku klienta

Klient wgrywa własny model (STL albo 3MF, do 20 MB), wybiera materiał i kolor, liczbę sztuk (1–50)
i wysyła zapytanie. Ty pobierasz plik, liczysz cenę i odpisujesz. Zamówienie i płatność ustalasz
z klientem e-mailem: zapytanie nie tworzy zamówienia w sklepie.

### Włączenie

Są **dwa przełączniki** i robią co innego:

| Przełącznik | Gdzie | Co robi |
|---|---|---|
| „Przyjmuję zapytania o druk z pliku” | Ustawienia sklepu → **Druk z pliku** | włącza formularz na stronie `/druk-z-pliku`. Wyłączony: strona prosi o wysłanie pliku e-mailem. Domyślnie wyłączony |
| „Przyjmuję druk z pliku klienta” | Ustawienia sklepu → **Treści sklepu** | pokazuje wzmianki o druku z pliku na stronie głównej, w menu, stopce, regulaminie, zwrotach i polityce prywatności. Domyślnie włączony |

Formularz przyjmuje zapytania tylko wtedy, gdy **oba** przełączniki są włączone. Wyłączony drugi
zamyka też formularz, nawet gdy pierwszy został włączony. Jeśli w ogóle nie drukujesz z plików
klientów, wyłącz oba. Pytanie o wydruk z własnego pliku jest też
wśród pytań na stronie głównej (**Treść → Pytania**): usuń je ręcznie.

Gdy formularz jest włączony, sprawdź go raz sam: wyślij zapytanie z małym plikiem STL. Zobaczysz
„Dziękujemy! Zapytanie dotarło…”, na e-mail kontaktowy przyjdzie „Nowe zapytanie o druk z pliku”,
a klient dostanie potwierdzenie (bez ustawionej poczty oba e-maile są tylko w logu sklepu).

### Wycena

1. Otwórz **Sprzedaż → Zapytania o druk** (albo odnośnik „Nowe zapytania o druk” na pulpicie).
2. Kliknij zapytanie. W bloku „Plik i wycena” kliknij **„Pobierz plik …”** i otwórz go w swoim
   slicerze.
3. Wpisz **„Cena za całość”** (za wszystkie sztuki) i **„Odpowiedź dla klienta”**.
4. Kliknij **Zapisz**, a potem **„Wyślij wycenę”**. Bez zapisu panel poprosi: „Najpierw zapisz
   zmiany…”.

Co się stanie: klient dostanie e-mail z ceną i Twoją odpowiedzią, stan zmieni się na „Wycenione”,
a panel pokaże „Wycena wysłana do klienta.”. E-mail nie idzie sam po zapisaniu: zawsze trzeba
kliknąć „Wyślij wycenę”. Gdy wycena nie wychodzi, sprawdź, czy cena jest większa od zera i czy
zapytanie nie jest odrzucone ani zamknięte.

Stany „Odrzucone” i „Zamknięte” ustawiasz sam w polu **„Stan”** w pasku po prawej.

### Limity i porządki

- Z jednego adresu internetowego: 3 zapytania na godzinę (10 prób). Z jednego e-maila: 3 na dobę.
  Cały sklep: 30 na dobę. Klient po przekroczeniu widzi komunikat, żeby spróbować później; przy
  limicie dla całego sklepu także prośbę o e-mail.
- Plik sklep ocenia po zawartości, nie po nazwie. Zapisuje go pod losową nazwą w katalogu
  `dane/zapytania-o-druk` na serwerze. Plik może pobrać tylko administrator.
- Zapytania odrzucone i zamknięte znikają razem z plikiem po 30 dniach od zmiany stanu, a nowe
  i wycenione po 90 dniach. Klient widzi tę informację przy formularzu. Porządki usuwają też pliki,
  do których nie prowadzi żadne zapytanie (np. po przerwanym zapisie), gdy mają ponad godzinę.
- Pliki zapytań mogą razem zająć najwyżej 2 GB. Powyżej formularz odmawia i prosi klienta o wysłanie
  pliku e-mailem, a Ty dostajesz e-mail „Formularz druku z pliku wstrzymany – brak miejsca”
  (najwyżej jeden na dobę). Miejsce zwolnisz, usuwając stare zapytania w **Sprzedaż → Zapytania
  o druk**.
- Pliki klientów to dane osobowe. Kopia `corepack pnpm backup` je obejmuje, a kopia z panelu nie
  ([WDROZENIE.md](WDROZENIE.md#kopie-zapasowe)).

Uwaga prawna: rzecz wydrukowana z pliku klienta może nie podlegać zwrotowi, ale tylko gdy klient wie
o tym przed zawarciem umowy. Napisz to w odpowiedzi z wyceną i skonsultuj z prawnikiem.

## Opinie kupujących

Opinię może wystawić tylko kupujący, i to dopiero gdy zamówienie ma stan „Wysłane”. Odnośnik „Oceń
zakup” jest w e-mailu o wysyłce i prowadzi do formularza na stronie zamówienia. Jedna opinia na
produkt w jednym zamówieniu. W panelu opinii nie da się dodać.

Nowa opinia ma stan **„Czeka na zatwierdzenie”** i nie jest widoczna w sklepie. O nowych opiniach
nie przychodzi e-mail ani wiadomość na Discord: sprawdzaj pulpit, sekcję „Opinie do zatwierdzenia”.

1. Kliknij „Przejrzyj opinie” na pulpicie albo **Sprzedaż → Opinie**, filtr „Czeka na zatwierdzenie”.
2. Przeczytaj opinię. Żeby ją pokazać, kliknij **„Zatwierdź”** na liście. Panel napisze „Opinia jest
   widoczna na stronie produktu.”.
3. Żeby odpowiedzieć, otwórz opinię, wpisz **„Odpowiedź sklepu”** i kliknij Zapisz.
4. Żeby ukryć opinię, otwórz ją i w polu **„Stan”** (pasek po prawej) wybierz „Ukryta”.

Ocena, treść i podpis klienta są tylko do odczytu. Nie ukrywaj opinii tylko dlatego, że są niskie:
na stronie produktu jest zdanie, że opinie sprawdzasz przed publikacją, i ma to być prawda. Ukrywaj
treści obraźliwe, cudze dane albo opinie niezwiązane z produktem.

Co zobaczy klient: na stronie produktu sekcja „Opinie kupujących” ze średnią oceną, liczbą opinii
i 10 najnowszymi. Bez zatwierdzonych opinii tej sekcji nie ma.

## Powiadomienia na Discordzie

Sklep może wysyłać wiadomość na kanał Discorda o każdym nowym zamówieniu i o każdej zaksięgowanej
wpłacie.

1. Na Discordzie: ustawienia kanału → Integracje → Webhooki → Nowy webhook → „Kopiuj adres URL
   webhooka”. Kanał powinien być prywatny: wiadomość ma imię i miejscowość klienta.
2. W panelu: **Ustawienia sklepu → Powiadomienia**, pole **„Adres webhooka Discord”**. Wklej adres
   (zaczyna się od `https://discord.com/api/webhooks/`).
3. Kliknij **Zapisz**, potem **„Wyślij wiadomość próbną”**.

Gdy się uda, panel napisze „Wysłano. Sprawdź kanał na Discordzie.”, a na kanale pojawi się wiadomość.
Gdy nie: panel podaje powód (zły adres albo Discord nie przyjął wiadomości). Najczęściej webhook
został usunięty na Discordzie: utwórz nowy i wklej jego adres.

Co jest w wiadomości: numer, kwota, sposób płatności, dostawa, imię i miejscowość klienta, pozycje
(kolor i rozmiar) i odnośnik do zamówienia w panelu. Błąd Discorda nigdy nie blokuje zamówienia, ale
trafia tylko do logu sklepu: panel go nie pokazuje. Puste pole = bez powiadomień.

Adres webhooka traktuj jak hasło: kto go zna, może pisać na Twój kanał.

## Przerwa (urlop)

1. Otwórz **Ustawienia sklepu → Przerwa**.
2. Zaznacz **„Mam przerwę (urlop)”**. Pojawią się pola:
   - **„Data powrotu”**: pierwszy dzień, w którym znów działasz. Puste = przerwa trwa, dopóki nie
     odznaczysz przełącznika;
   - **„Krótki komunikat”**: do 160 znaków, domyślnie „Mamy przerwę w pracowni.”;
   - **„Na czas przerwy nie przyjmuj zamówień”**.
3. Zapisz.

Co zobaczy klient: pasek na górze każdej strony z komunikatem i datą powrotu. Jeśli wstrzymasz
zamówienia, koszyk zamiast przejścia do zamówienia pokaże, że sklep ma przerwę, a rzeczy w koszyku
poczekają. Bez wstrzymania zamówienia wpadają normalnie, a pasek tylko uprzedza o dłuższym czasie.

W dniu powrotu przerwa wyłączy się sama. Na pulpicie, dopóki trwa, widać sekcję „Przerwa jest
włączona”.

Przerwa nie blokuje: płatności za zamówienia złożone wcześniej (klient nadal może kliknąć „Zapłać
teraz”) ani zapytań o druk z pliku. Jeśli nie chcesz ich w czasie urlopu, wyłącz też „Przyjmuję
zapytania o druk z pliku” (Ustawienia sklepu → Druk z pliku).

## Treści sklepu

**Ustawienia sklepu → Treści sklepu** zmienia zdania, które klient widzi na stronie głównej, w menu
i w dokumentach. Puste pole = tekst wzorcowy, podany pod polem w panelu.

| Pole | Co zmienia |
|---|---|
| Przyjmuję druk z pliku klienta | wzmianki o druku z pliku (część [Druk z pliku klienta](#druk-z-pliku-klienta)) |
| Wysyłam do | „Tylko Polska” albo „Polska i Unia Europejska”. Zmienia tylko zdanie w regulaminie: wysyłkę za granicę ustalasz z klientem w wiadomości. Formularz zamówienia przyjmuje tylko adresy w Polsce |
| Ile rzeczy drukujesz dziennie | termin „Zamów dziś, wyślemy około …” (część [Termin wysyłki](#termin-wysyłki-z-kolejki-druku)) |
| Hasło na stronie głównej | duży napis na górze, do 120 znaków |
| Podtytuł strony głównej | zdanie pod hasłem, do 240 znaków |
| Wstęp sekcji „Jak to działa” | do 300 znaków |
| O pracowni | kilka akapitów o Tobie nad pytaniami na stronie głównej, do 1200 znaków. Akapity oddziel pustą linią. Puste = sekcji nie ma |

Wpisujesz zwykły tekst, bez znaczników HTML. Po zapisie otwórz stronę główną sklepu i sprawdź,
jak to wygląda. Pełny regulamin i politykę prywatności zmienia się w plikach
([PIERWSZE-KROKI.md](PIERWSZE-KROKI.md#7-regulamin-polityka-prywatności-zwroty)).

## Płatności, które trzeba sprawdzić

Sklep nigdy sam nie oznacza zamówienia jako opłaconego, gdy coś się nie zgadza. Zamiast tego
zapisuje sprawę (albo znacznik wpłaty) i ostrzega Cię. Decyzję podejmujesz Ty, po sprawdzeniu w panelu operatora płatności
(np. Stripe) albo w banku.

### Płatność do sprawdzenia

Sprawa **„Płatność do sprawdzenia”** pojawia się w zamówieniu, które czeka na płatność online,
gdy:

- operator potwierdził inną kwotę lub walutę niż w zamówieniu;
- od złożenia minęło ponad 25 godzin, a operator nie dał znać;
- operator pokazuje płatność jako opłaconą, ale potwierdzenie do sklepu nie dotarło.

Każda sprawa to osobny wpis: zamówienie może mieć ich kilka (np. zwrot, a potem spór), nowa nie
zastępuje starszej. Ta sama wiadomość od operatora powtórzona kilka razy daje jeden wpis i jeden
e-mail. Zamówienia z co najmniej jedną nierozstrzygniętą sprawą widać na pulpicie w sekcji
**„Płatności online do sprawdzenia”** (dopóki ich nie rozstrzygniesz), a na liście zamówień pod
skrótem **„Płatność do sprawdzenia”** (prowadzi tam też link „Pokaż na liście zamówień” pod sekcją
pulpitu). Ten skrót nie pojawia się w oknie „Filtry” listy; do wszystkich zamówień wracasz skrótem
**„Wszystkie”**. Co zrobić:

1. Otwórz zamówienie. Na dole, w części „Płatność do sprawdzenia”, jest tabela spraw: powód, kwota,
   data i „Id płatności”. Nierozstrzygnięte mają oznaczenie „Do sprawdzenia”.
2. Znajdź płatność po jej id w panelu operatora (w Stripe: Payments, wyszukiwarka).
3. Pieniądze są na koncie i kwota się zgadza: kliknij w zamówieniu „Oznacz jako opłacone”. Nie
   ma pieniędzy: „Anuluj zamówienie”.
4. Rozstrzygnij sprawę: kliknij ją w tabeli, zaznacz **„Rozstrzygnięta”**, w polu „Notatka” możesz
   zapisać, co zrobiłeś (np. „zwrot przelewem 12.12”), i kliknij „Zapisz”. Datę i to, kto
   rozstrzygnął, sklep wpisze sam.

Rozstrzygnięcie to tylko Twoja notatka „załatwione”: nie zmienia stanu zamówienia ani płatności
(do tego służą przyciski w zamówieniu). Gdy pomylisz sprawę, odznacz „Rozstrzygnięta” — wróci na
pulpit. Wszystkie sprawy ze wszystkich zamówień są też w menu **Sprzedaż → Płatności do
sprawdzenia**. Usunąć sprawy się nie da: zostaje ślad, co się działo z płatnością.

Sprawę dostaje też zamówienie **już opłacone**, gdy operator płatności (Stripe) zgłosi coś po
zapłacie. Stan zamówienia się wtedy nie zmienia. Powód widać w tabeli spraw i na pulpicie:

| Powód | Co zrobić |
|---|---|
| Zwrot płatności (cały albo część) | jeśli zamówienia nie realizujesz, anuluj je w panelu sklepu. Kwota w sprawie to suma zwrotów do tej chwili; każdy kolejny częściowy zwrot to nowa sprawa |
| Nieudany zwrot | zwrot nie dotarł do klienta, pieniądze wróciły na saldo Stripe. Skontaktuj się z klientem i oddaj pieniądze inną drogą |
| Spór (chargeback) | klient zakwestionował płatność w banku. Wyślij dowody (np. potwierdzenie nadania) w panelu Stripe przed terminem z e-maila. Bez odpowiedzi spór przepada, a Stripe zabiera kwotę z salda |
| Możliwa druga wpłata | zamówienie oznaczyłeś ręcznie jako opłacone, a potem klient zapłacił jeszcze przez Stripe. Sprawdź oba wpływy i zwróć jeden z nich |

Gdy na pulpicie jest zdanie „… zamówień opłacanych online czeka na płatność dłużej niż 25 godzin”,
a takich zamówień przybywa, sprawdź webhook w panelu Stripe i sekret w `.env`
([PLATNOSCI-KROK-PO-KROKU.md](PLATNOSCI-KROK-PO-KROKU.md#2-stripe-konto-i-tryb-testowy)).

### Wpłata do wyjaśnienia

Znacznik **„Wpłata do wyjaśnienia”** dostaje zamówienie anulowane, za które pieniądze przyszły
później. Na pulpicie: sekcja **„Płatności do wyjaśnienia”**. Masz dwie drogi:

- zwróć pieniądze klientowi w panelu operatora płatności;
- albo realizuj zamówienie: zmień jego stan na „Opłacone”. To jedyny przypadek, w którym anulowane
  zamówienie da się przywrócić.

### Alarmy e-mail

Na adres z pola „E-mail kontaktowy” (Ustawienia sklepu → Sklep) przychodzą:

| Temat | Co znaczy |
|---|---|
| Webhook płatności odrzucany (…) – sprawdź sekret | operator wysyła potwierdzenia, a sklep ich nie przyjmuje: zły `STRIPE_WEBHOOK_SECRET`. Najwyżej jeden e-mail na godzinę |
| Webhook płatności w złym formacie (…) – sprawdź ustawienia | punkt odbioru w Stripe ma format „Thin” zamiast „Snapshot”. Najwyżej jeden e-mail na godzinę |
| Płatność do sprawdzenia: zamówienie … | niezgodna kwota lub waluta |
| Zwrot płatności, Nieudany zwrot płatności, Spór o płatność (chargeback), Możliwa druga wpłata | sprawa po opłaceniu; tabela wyżej |
| Formularz druku z pliku wstrzymany – brak miejsca | pliki zapytań zajęły 2 GB; część [Druk z pliku klienta](#druk-z-pliku-klienta) |
| Wpłata do wyjaśnienia: anulowane zamówienie … | wpłata po anulowaniu |
| Nowe zamówienie …, Nowe zapytanie o druk z pliku | zwykłe powiadomienia |

Gdy pole jest puste albo poczta nie działa, alarmy zostają tylko w logu sklepu. Wtedy zaglądaj
na pulpit codziennie.

### Gdy e-mail do klienta nie wyszedł

Gdy e-mail o złożeniu, opłaceniu, wysyłce albo anulowaniu nie wyjdzie, w zamówieniu, w sekcji
„Historia zmian stanu”, pojawia się wpis z tekstem „e-mail „…” nie wyszedł”. Napisz wtedy do klienta
sam i sprawdź pocztę ([WDROZENIE.md](WDROZENIE.md#test-poczty)).

## Sprzedaż bez firmy: licznik limitu

Jeśli sprzedajesz w ramach działalności nierejestrowanej, panel może liczyć przychód w kwartale.

1. Otwórz **Ustawienia sklepu → Bez firmy** (zakładkę widzi tylko administrator).
2. Zaznacz **„Sprzedaję bez firmy (działalność nierejestrowana)”**.
3. Sprawdź **„Limit przychodu na kwartał”**. Domyślnie 10 813,50 zł: to kwota na 2026 r. (225%
   minimalnego wynagrodzenia). Na początku każdego roku sprawdź nową kwotę na
   [biznes.gov.pl](https://www.biznes.gov.pl/pl/portal/00115) i wpisz ją.
4. Zapisz.

Co zobaczysz: na pulpicie kartę „Przychód w tym kwartale” z kwotą, procentem limitu i paskiem. Od 80%
karta ostrzega, a po przekroczeniu przypomina o rejestracji działalności.

Licznik bierze zamówienia opłacone (także w druku i wysłane) według dnia potwierdzenia płatności,
z dostawą. Nie liczy anulowanych ani sprzedaży poza sklepem. Gdy sprzedajesz też gdzie indziej
(targi, inne serwisy), licz to sam.

To pomoc, nie porada podatkowa. Rachunek do druku przy zaznaczonym polu ma dopisek o działalności
nierejestrowanej.

## Statystyki sprzedaży

Pulpit pokazuje, gdy masz opłacone zamówienia:

- **„Przychód z opłaconych zamówień”**: ostatnie 7 i ostatnie 30 dni, z dostawą;
- **„Co się sprzedaje”**: najlepsze 5 produktów i 5 kolorów filamentu za ostatnie 30 i 90 dni
  (sztuki i kwota bez dostawy) oraz tabela „Przychód miesiąc do miesiąca” za 6 miesięcy.

Liczą się tylko zamówienia opłacone, według dnia opłacenia. Zamówienia próbne, które oznaczyłeś jako
opłacone, też się liczą.

## Kopia zapasowa z panelu

Na dole pulpitu, w sekcji „Kopia zapasowa”, kliknij **„Pobierz kopię zapasową”**. Przeglądarka
pobierze plik `kopia-sklepu-RRRR-MM-DD_GGMM.db`. Może to zrobić tylko administrator, najwyżej 5 razy
na godzinę.

Ta kopia to **sama baza**: zamówienia, produkty, ustawienia, konta klientów. Nie ma w niej zdjęć,
modeli 3D ani plików z zapytań o druk. Pełną kopię robi `corepack pnpm backup` na serwerze
([WDROZENIE.md](WDROZENIE.md#kopie-zapasowe)). Plik ma dane osobowe i skróty haseł: trzymaj go jak
dokumenty klientów, nie wysyłaj nikomu.

### Odtwarzanie z pliku `.db`

**Nikt jeszcze nie sprawdził tej drogi na żywo.** Jeśli masz pełną kopię z `corepack pnpm backup`,
użyj raczej jej (WDROZENIE.md, „Odtwarzanie”).

1. Zatrzymaj sklep: na komputerze Ctrl+C w oknie z `corepack pnpm dev`, na serwerze
   `sudo systemctl stop sklep`.
2. W katalogu `dane` zmień nazwę obecnego pliku `sklep.db`, np. na `sklep-stary.db`. Jeśli obok
   są pliki `sklep.db-wal` albo `sklep.db-shm`, przenieś je w to samo miejsce.
3. Wgraj pobrany plik do `dane` i nadaj mu nazwę `sklep.db`. Na serwerze plik musi należeć do
   użytkownika `sklep` (`sudo chown sklep:sklep /srv/sklep/dane/sklep.db`).
4. Jeśli kopia jest z wcześniejszej wersji sklepu, uruchom:

   ```bash
   corepack pnpm aktualizuj
   ```

5. Uruchom sklep i zaloguj się do panelu. Zamówienia i produkty mają być takie jak w chwili kopii.

Gdy sklep nie startuje albo panel pokazuje błędy, zatrzymaj go, przywróć nazwę `sklep.db` staremu
plikowi i uruchom ponownie.

W Dockerze baza leży w wolumenie `baza` (`/app/baza/sklep.db`), a nie w katalogu `dane`.

## Mapa witryny i wyszukiwarki

Sklep sam tworzy mapę witryny pod adresem `/sitemap.xml` (np. `https://twoj-sklep.pl/sitemap.xml`).
Są w niej: strona główna, katalog, kategorie, opublikowane produkty i strony z dokumentami. Szkiców
nie ma. Mapa odświeża się co godzinę. Plik `/robots.txt` wskazuje mapę wyszukiwarkom i zamyka przed
nimi panel, konto klienta i zamówienia. Na komputerze (`localhost`) `robots.txt` zamyka cały sklep.

Adres w mapie pochodzi z `NEXT_PUBLIC_SERVER_URL` w `.env`. Po zmianie domeny zbuduj sklep ponownie.

Co możesz ustawić w panelu:

- **produkt, zakładka SEO**: „Tytuł w wyszukiwarce”, „Opis w wyszukiwarce”, „Obraz przy
  udostępnianiu”. Puste pola = nazwa produktu, krótki opis i pierwsze zdjęcie. Podgląd wyniku jest
  pod polami;
- **kategoria, pole „Opis”**: pojawia się nad listą produktów i jako opis dla wyszukiwarek. Bez opisu
  sklep ułoży go z szablonu;
- **Ustawienia sklepu → Sklep → „Opis sklepu”**: opis strony głównej.

Dane dla wyszukiwarek o produktach, cenach, dostępności i ocenach z opinii sklep dodaje sam.

Żeby Google szybciej znalazł sklep, możesz dodać go w Google Search Console i zgłosić tam adres mapy
witryny. To krok poza sklepem; szablon go nie robi i nikt go nie sprawdzał z tym szablonem.

## Porządki po zdjęciach pokazowych

Starsze wersje szablonu przy każdym `corepack pnpm seed` dokładały kopie zdjęć i modeli pokazowych
(w „Zdjęcia i pliki” i „Modele 3D” te same pliki z dopiskiem `-3`, `-7`). Seed już tego nie robi.
Stare kopie usuniesz poleceniem na serwerze, w katalogu sklepu:

1. `corepack pnpm backup`: najpierw kopia.
2. `corepack pnpm seed porzadki`: podgląd, czyli lista plików, które polecenie by usunęło. Niczego
   nie zmienia.
3. `corepack pnpm seed porzadki usun`: usuwa pliki z tej listy, razem z plikami na dysku.

Na liście są tylko pliki pokazowe z szablonu (te same nazwy co w katalogu `assets/`), na które nie
wskazuje żaden dokument ani ustawienie, także w szkicu i w starszej wersji produktu (przywrócenie
wersji nie zostawi pustego zdjęcia). Kopia użyta w starszej wersji zostaje więc na miejscu.
Zdjęcia i modele, które wgrałeś sam, mają inne nazwy i nigdy na nią nie trafiają.

## Czego nikt nie sprawdził na żywo

Stan na 14 grudnia 2026 r. Funkcje z tego pliku mają testy automatyczne, ale te rzeczy nie były
sprawdzone z prawdziwymi usługami:

- powiadomienia na prawdziwym kanale Discorda (testy podmieniają Discorda);
- e-maile przez prawdziwy serwer SMTP: wycena druku z pliku, alarmy, e-mail o wysyłce z odnośnikiem
  do opinii;
- odnośniki śledzenia przesyłki na stronach przewoźników (adresy mogą się zmienić);
- odtwarzanie bazy z pliku `.db` pobranego z panelu;
- mapa witryny w Google Search Console.

Jeśli coś z tej listy u Ciebie działa albo nie działa, daj znać autorom szablonu.
