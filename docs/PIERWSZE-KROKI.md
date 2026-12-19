# Pierwsze kroki: z pokazowego sklepu do własnego

Ten plik zakłada, że sklep działa na Twoim komputerze (README, „Start na własnym komputerze”: kreator
`corepack pnpm pierwszy-start`, potem `corepack pnpm dev`) i że jesteś zalogowany w panelu
`http://localhost:3210/admin`. Wszystko, co tu ustawisz w panelu, zapisuje się w bazie
`dane/sklep.db`. Na serwerze robisz to samo w panelu pod swoją domeną.

Panel ma menu po lewej stronie, podzielone na grupy: Sprzedaż, Katalog, Treść i Ustawienia. Strona startowa panelu to pulpit „Dziś” z listą „Zanim wpuścisz klientów”. Ta lista
sama sprawdza, czego jeszcze brakuje, i ma odnośniki do właściwych ekranów.

## 1. Dane pokazowe: zostawić, podmienić czy zacząć od zera

Odpowiedź „tak” na pytanie kreatora „Wgrać produkty pokazowe?” (albo komenda `corepack pnpm seed`)
wgrywa przykładowy sklep „Warstwa” z pliku `dane/sklep.json` i zdjęć z katalogu `assets/`. Ten plik służy tylko do danych pokazowych i do testów automatycznych. Własnych produktów
nie wpisuj do niego. Lista „Zanim wpuścisz klientów” rozpoznaje produkty pokazowe po adresach
z tego pliku, więc Twoje produkty w nim wpisane uznałaby za pokazowe.

Masz dwie drogi. Jeśli zaczynasz, wybierz drogę A: gotowy produkt pokazowy jest najlepszą ściągą,
jak wypełnić własny.

### Droga A: usuń dane pokazowe w panelu

Najpierw obejrzyj, jak wygląda gotowy produkt (np. „Wazon Spirala”), bo przyda się jako wzór. Potem
usuwaj w tej kolejności. Na liście zaznaczasz pole wyboru w nagłówku tabeli (zaznacza wszystko na
stronie), a potem wybierasz usunięcie.

1. **Warianty** (osobna pozycja na końcu menu). Usuń wszystkie, zanim dodasz własne produkty.
2. **Katalog → Produkty.** Usuń wszystkie 8 produktów.
3. **Katalog → Filamenty i rozmiary.** Usuń rozmiary pokazowe: to te, których „Wartość techniczna”
   zaczyna się od nazwy produktu, np. `wazon-spirala-m`. Kolory filamentu możesz zostawić i zmienić
   im nazwy i barwy albo usunąć te, których nie masz.
4. **Katalog → Kategorie.** Zmień nazwy na swoje albo usuń.
5. **Katalog → Zdjęcia i pliki** oraz **Katalog → Modele 3D.** Usuń pliki pokazowe.
6. **Treść → Pytania.** Przepisz odpowiedzi na swoje albo usuń.
7. **Ustawienia → Dostawy.** Ustaw swoje ceny i miejsce odbioru osobistego (opis w punkcie 6).
8. **Ustawienia → Ustawienia sklepu.** Podmień dane przykładowe: e-mail kontaktowy
   `kontakt@example.com` (punkt 4) i dane sprzedawcy „Perun Przykładowy” (punkt 5). Wpisz dane do
   przelewu, bo zasiew ich nie wpisuje (punkt 5).

Nie usuwaj niczego w grupie **Techniczne → Typy wariantów**. Sklep potrzebuje tam dwóch typów:
`kolor` i `rozmiar`.

Po usunięciu nie uruchamiaj już `corepack pnpm seed`: komenda wgrałaby produkty pokazowe z powrotem.

### Droga B: pusta baza bez danych pokazowych

Zatrzymaj sklep (Ctrl+C) i usuń bazę oraz wgrane pliki. To kasuje wszystko, także zamówienia
próbne:

```powershell
Remove-Item -Recurse -Force dane\sklep.db*, public\media, public\modele3d
```

Uruchom kreator jeszcze raz:

```powershell
corepack pnpm pierwszy-start
```

Utworzy pustą bazę i zapyta o konto administratora (hasło co najmniej 12 znaków; wpisywanych znaków
nie widać, to normalne). Na pytanie „Wgrać produkty pokazowe?” odpowiedz `n`. Bez kreatora:
`corepack pnpm aktualizuj`, potem `corepack pnpm admin:utworz` (na końcu pojawia się
`Utworzono konto administratora … Zaloguj się w /admin.`).

W pustej bazie nie ma typów wariantów. Zanim dodasz produkty z kolorami, otwórz **Techniczne →
Typy wariantów** i utwórz dwa wpisy:

| Pole `Label` | Pole `Name` |
|---|---|
| Kolor filamentu | `kolor` |
| Rozmiar | `rozmiar` |

Pole `Name` musi mieć dokładnie te słowa, małymi literami. Po nich sklep rozpoznaje, który wybór
jest kolorem, a który rozmiarem.

Pusta baza nie ma też sposobów dostawy ani danych do przelewu. Dopóki ich nie dodasz (punkty 5 i 6),
przy zamówieniu sklep pisze „Sklep chwilowo nie przyjmuje zamówień”.

## 2. Kolory filamentu i rozmiary

**Katalog → Filamenty i rozmiary.** Jeden wpis to jeden kolor albo jeden rozmiar.

Kolor filamentu:

- Nazwa: to, co widzi klient, np. „Szałwia”;
- Rodzaj: Kolor filamentu;
- Wartość techniczna: krótka nazwa bez spacji i polskich znaków, np. `szalwia`;
- Kolor (hex): barwa próbki w formacie `#RRGGBB`, np. `#8FAE8B`;
- Materiał: np. „PLA mat”.

Gdy skończy Ci się filament, zaznacz w kolorze pole „Dostępność” (chwilowo brak). Klient zobaczy kolor
jako niedostępny i go nie zamówi, dopóki nie odznaczysz.

Rozmiar:

- Nazwa: np. „24 cm”;
- Rodzaj: Rozmiar;
- Wartość techniczna: np. `wazon-24`;
- Dopłata: ile dodać do ceny produktu, w złotych, np. `30,00`; puste pole albo `0` to bez dopłaty.
  Przy kolorze filamentu zostaw to pole puste.

**Jak wpisywać kwoty.** Wszystkie kwoty w panelu (cena produktu, dopłata, cena dostawy, próg darmowej
dostawy) wpisujesz w złotych, z przecinkiem przed groszami: `49,50`, `16,99`, `250`. Tysiące możesz
oddzielić spacją: `1 249,00`. Panel odrzuca zapis, z którego nie wiadomo, o jaką kwotę chodzi, np.
`1.234,50` (kropka i przecinek naraz) albo `12,345` (trzy cyfry po przecinku), i mówi, jak go
poprawić. Kwota nie może być ujemna ani większa niż 999 999,99 zł.

## 3. Własny produkt

**Katalog → Produkty**, utwórz nowy. Produkt ma kilka zakładek.

- **Nazwa** na górze i **Kategorie** w kolumnie z boku. Zaznacz „Nowość”, jeśli chcesz.
- **Treść.** Opis produktu i Galeria zdjęć. Przy każdym zdjęciu możesz wybrać „Kolor na zdjęciu”;
  sklep pokaże je, gdy klient kliknie tę próbkę. To pole pojawia się, gdy produkt ma włączone kolory
  (zakładka Cena i warianty).
- **Druk 3D.** Krótki opis (pod nazwą), Materiał, Wymiary w milimetrach, Waga, Czas druku, Wysokość
  warstwy, Model 3D (GLB). Te dane klient widzi na stronie produktu.
- **Cena i warianty.** Pole „Cena brutto”: cena, którą płaci klient, w złotych, np. `49,50`. Przy
  produkcie z wariantami to cena bazowa. Jeśli produkt ma kolory lub rozmiary, zaznacz „Produkt ma
  kolory lub rozmiary do wyboru”, wybierz typy (Kolor filamentu, a jeśli trzeba także Rozmiar)
  i zapisz produkt.
- **SEO.** Tytuł i opis dla wyszukiwarek. Możesz zostawić podpowiedź z panelu.

**Warianty.** Wariant to jedno połączenie koloru i rozmiaru, np. „Szałwia, 24 cm”. Po zapisaniu
produktu z włączonymi typami na tej samej zakładce pojawia się lista wariantów z możliwością dodania
nowego. Dodaj wariant dla każdego połączenia, które chcesz sprzedawać, i opublikuj go. Pięć kolorów
w dwóch rozmiarach to dziesięć wariantów. Ceny wariantu nie wpisujesz: sklep liczy ją sam (cena
bazowa produktu plus dopłata rozmiaru) i pokazuje w wariancie w polu „Cena brutto” tylko do odczytu.
Gdy zmienisz cenę opublikowanego produktu, sklep sam przeliczy ceny jego wariantów. Po zmianie samej
dopłaty rozmiaru tak się nie dzieje: cena wariantu przelicza się dopiero przy jego kolejnym zapisie.
Dlatego dopłaty ustal, zanim dodasz warianty, i po każdej zmianie dopłaty sprawdź cenę wariantów.
Kolor bez wariantu nie pojawi się na stronie produktu.

Produkt bez kolorów i rozmiarów zostaw z wyłączonymi wariantami; ma wtedy jedną cenę.

**Publikacja.** Klient widzi tylko produkty opublikowane. Szkic możesz zapisywać i poprawiać do woli.

### Zdjęcia

- formaty: JPG, PNG, WebP, AVIF; SVG jest odrzucane;
- jeden plik do 8 MB;
- każde zdjęcie wymaga pola „Opis zdjęcia” (co na nim widać; czytają go czytniki ekranu
  i wyszukiwarki).

Sklep nie zmniejsza zdjęć. Przed wgraniem zmniejsz je do rozsądnego rozmiaru (np. 1600 px
szerokości), bo duże pliki spowalniają stronę na telefonie.

### Modele 3D

- tylko format GLB (glTF 2.0, plik z rozszerzeniem `.glb`); inne pliki panel odrzuca;
- jeden plik do 30 MB.

Plik STL albo 3MF zamienisz na GLB np. w darmowym Blenderze: zaimportuj model, potem eksport do
glTF 2.0 i format „glTF Binary (.glb)”. Model jest opcjonalny. Bez niego strona produktu pokazuje
same zdjęcia.

## 4. Wygląd: nazwa, logo, kolor

**Ustawienia → Ustawienia sklepu**, zakładki:

- **Sklep:** Nazwa sklepu (widoczna na stronie i w tytule karty przeglądarki), Podpis pod nazwą,
  Opis sklepu (dla wyszukiwarek), Logo (najlepiej PNG lub WebP z przezroczystym tłem; bez logo jest
  sama nazwa), E-mail kontaktowy i Telefon kontaktowy, Czas odpowiedzi na wiadomości (np. „zwykle
  w ciągu jednego dnia roboczego”; widać go na stronie Kontakt, puste pole go ukrywa), Discord,
  Instagram, Czas realizacji w dniach roboczych.
- **Wygląd:** Motyw (Jasny albo Nocny) i Kolor akcentu. Akcent to kolor głównego przycisku i licznika
  koszyka. Wybierz jeden z pięciu gotowych albo wpisz własny `#RRGGBB`. Własny kolor musi spełnić dwa
  warunki: tekst na przycisku ma kontrast co najmniej 4,5:1 (da się go przeczytać), a sam kolor
  odcina się od tła sklepu w obu motywach, jasnym i nocnym, co najmniej 3:1 (klient może przełączyć
  motyw). Panel pokazuje wynik od razu przy polu i nie zapisze koloru, który nie spełnia warunków.
  Wybierz wtedy wyraźniejszy odcień albo gotowy kolor. Gotowe kolory z listy zawsze można zapisać.

Pamiętaj też o `SITE_NAME` w `.env`: to nazwa w e-mailach (README, część „Plik .env”).

**E-mail kontaktowy to też Twoja skrzynka na powiadomienia.** Na ten adres sklep wysyła e-mail
o każdym nowym zamówieniu („Nowe zamówienie <numer>: <kwota>”) i powiadomienie, gdy operator
płatności potwierdzi wpłatę za zamówienie, które było już anulowane. Zasiew wpisuje tu
`kontakt@example.com`: zmień go na swój adres. E-maile wychodzą naprawdę dopiero po ustawieniu poczty
(`SMTP_*` w `.env`, [WDROZENIE.md](WDROZENIE.md#poczta)).

## 5. Dane sprzedawcy i dane do przelewu

**Ustawienia sklepu → Sprzedawca:** imię i nazwisko albo nazwa firmy, NIP (zostaw puste, jeśli
sprzedajesz bez firmy), ulica i numer, kod pocztowy (`00-000`), miejscowość. Te dane pokazują się
w stopce, na stronie kontaktu, w regulaminie i w polityce prywatności.

**Uwaga: te dane zobaczy każdy, kto wejdzie na stronę sklepu**, także telefon i e-mail z zakładki
Sklep. Jeśli sprzedajesz z domu, zastanów się, jaki adres i numer telefonu tu wpisujesz (np. osobny
numer tylko do sklepu). Telefon kontaktowy możesz zostawić pusty. Jeśli nie masz
18 lat albo sprzedajesz bez firmy, zasady sprzedaży sprawdź z rodzicem lub opiekunem na
[biznes.gov.pl](https://www.biznes.gov.pl).

Po `corepack pnpm seed` są tu dane przykładowe: „Perun Przykładowy — dane przykładowe”, „ul. Przykładowa
1”, „Przykładowo”. Dopóki ich nie zmienisz, lista „Zanim wpuścisz klientów” pokazuje punkt „Dane
sprzedawcy” jako do zrobienia. Ten sam punkt przypomina o adresie do zwrotów (punkt 7) i o miejscu
odbioru osobistego (punkt 6): pusty adres do zwrotów oznacza adres sprzedawcy, a odbiór osobisty
w danych pokazowych ma adres przykładowy.

**Ustawienia sklepu → Płatności:** odbiorca przelewu, numer rachunku (26 cyfr; panel sprawdza sumę
kontrolną, więc literówka nie przejdzie), telefon do BLIK-a, dopisek dla klienta. Zasiew niczego tu
nie wpisuje. Klient widzi płatność przelewem dopiero wtedy, gdy jest odbiorca z numerem rachunku albo
telefon do BLIK-a. Jeśli nie ma ani tych danych, ani płatności online, sklep przy zamówieniu pisze
„Sklep chwilowo nie przyjmuje zamówień”. Opis płatności:
[PLATNOSCI-KROK-PO-KROKU.md](PLATNOSCI-KROK-PO-KROKU.md).

## 6. Dostawy i ceny

**Ustawienia → Dostawy.** Każdy sposób dostawy ma:

- Klucz: krótka nazwa techniczna bez spacji, np. `paczkomat`. Nie zmieniaj jej, gdy sklep przyjmuje
  już zamówienia;
- Nazwa: to, co widzi klient;
- Cena brutto: kwota w złotych, np. `16,99`; `0` to dostawa bez opłaty;
- Czas dostawy: tekst dla klienta, np. „1–2 dni robocze”;
- Miejsce odbioru: tylko dla odbioru osobistego, adres albo opis miejsca, np. „Kraków, ul. Długa 1
  (pracownia)”. Klient widzi je przy sposobie dostawy, a regulamin podaje je obok czasu dostawy. Przy
  wysyłce zostaw puste. W danych pokazowych „Odbiór osobisty” ma tu adres przykładowy: zmień go albo
  usuń ten sposób dostawy;
- „Klient podaje kod punktu odbioru”: zaznacz dla paczkomatów. Klient wpisuje kod punktu ręcznie
  (sklep nie ma mapy punktów);
- Kolejność: mniejsza liczba wyżej na liście.

Darmowa dostawa od wybranej kwoty: **Ustawienia sklepu → Dostawa**, pole „Darmowa dostawa od kwoty”,
kwota w złotych, np. `250,00`. Puste pole wyłącza darmową dostawę.

## 7. Regulamin, polityka prywatności, zwroty

Strony `/regulamin`, `/polityka-prywatnosci`, `/zwroty` i `/kontakt` są gotowymi tekstami, które
same biorą dane z Ustawień sklepu. Nie ma w nich miejsc w nawiasach do uzupełnienia ani ramki „to
jest wzór”. Gdy jakieś pole w ustawieniach jest puste, zdanie z nim znika albo brzmi ogólnie (np. „adres
podamy w odpowiedzi na Twoją wiadomość”). Zmiany w panelu widać na stronach od razu.

**Co ustawiasz w panelu.** Ustawienia sklepu, zakładka **Zwroty i dokumenty**:

- Dni na odstąpienie od umowy: domyślnie 14. Panel nie przyjmie mniej niż 14 (minimum z ustawy
  o prawach konsumenta). Ta sama liczba jest w regulaminie, na stronie zwrotów i na karcie produktu;
- Kto płaci za odesłanie rzeczy: Klient albo Sprzedawca (przy odstąpieniu od umowy);
- Adres do zwrotów: gdzie klient odsyła rzeczy. Puste pole oznacza adres sprzedawcy z zakładki
  Sprzedawca;
- Regulamin i polityka prywatności obowiązują od: data, która pojawia się na końcu obu dokumentów.
  Puste pole to dokumenty bez daty. Zmień datę, gdy zmieniasz zasady sklepu.

Pozostałe dane strony biorą z innych miejsc:

| Strona | Dane z panelu i z `.env` |
|---|---|
| Regulamin | nazwa sklepu; adres strony (`NEXT_PUBLIC_SERVER_URL`); dane sprzedawcy z NIP; e-mail, telefon i adres do kontaktu; czas realizacji; sposoby dostawy z ceną, czasem i miejscem odbioru; próg darmowej dostawy; płatności włączone w sklepie i nazwa operatora płatności online; liczba dni na zapłatę przelewem (`PRZELEW_DNI_NA_WPLATE`); dni na odstąpienie; data obowiązywania |
| Polityka prywatności | nazwa sklepu; sprzedawca jako administrator danych; e-mail i adres do spraw danych; operator płatności online; firmy przewozowe (sposoby dostawy bez miejsca odbioru); przelew; data obowiązywania |
| Zwroty i reklamacje | e-mail; dni na odstąpienie; kto płaci za odesłanie; adres do zwrotów (bez niego adres sprzedawcy, bez obu zdanie o podaniu adresu w odpowiedzi) |
| Kontakt | e-mail, telefon, dane sprzedawcy, Discord, Instagram, czas odpowiedzi na wiadomości |

Na pulpicie lista „Zanim wpuścisz klientów” ma punkt „Sprawdź regulamin i politykę prywatności”.
Przypomina, że te teksty to wzór, nie porada prawna. Punkt jest gotowy dopiero po wpisaniu daty
obowiązywania, więc wpisz ją, gdy przeczytasz dokumenty na stronie sklepu (najlepiej z prawnikiem).

**Co nadal wymaga zmiany w pliku.** Reszta treści to stały tekst w plikach stron:
`src/app/(app)/regulamin/page.tsx`, `src/app/(app)/polityka-prywatnosci/page.tsx`,
`src/app/(app)/zwroty/page.tsx`, `src/app/(app)/kontakt/page.tsx`. Panel tego nie zmieni. Przykłady:

- druk z pliku klienta (np. STL) przesłanego e-mailem: opisują go regulamin, zwroty, polityka
  prywatności, strona kontaktu i strona główna;
- obszar dostawy („Sklep wysyła zamówienia na terenie Polski”) i zdanie o dowodzie zakupu;
- pojęcia, wymagania techniczne, kolejność składania zamówienia, rozwiązywanie sporów;
- w polityce prywatności: jakie dane zbierasz, podstawy prawne, okresy przechowywania i pliki cookies
  (tekst mówi, że sklep nie używa narzędzi analitycznych ani reklamowych);
- w zwrotach: termin 14 dni na odesłanie rzeczy i na zwrot pieniędzy, czas odpowiedzi na reklamację,
  cechy druku 3D.

Jak poprawić zdanie w pliku:

1. Otwórz plik w edytorze tekstu, najlepiej w darmowym Visual Studio Code (Notatnik też wystarczy).
2. Znajdź zdanie (Ctrl+F) i zmień sam tekst. Nie ruszaj znaczników w nawiasach `<` `>` ani
   wyrażeń w `{` `}`, a w swoim tekście nie używaj tych znaków.
3. Zapisz plik. Przy `corepack pnpm dev` strona odświeży się sama. Jeśli zamiast strony pojawi się
   błąd, cofnij ostatnią zmianę (Ctrl+Z) i sprawdź, czy nie usunąłeś nawiasu.

Usunięcie całego fragmentu (np. o druku z pliku klienta, jeśli go nie robisz) to już zmiana w kodzie
strony, a nie tylko w tekście: usuwa się całe bloki i łatwo zostawić niedomknięty nawias. Poproś o nią
kogoś, kto zna React.

Na serwerze po zmianie tych plików trzeba zbudować sklep ponownie (docs/WDROZENIE.md, aktualizacja).
Własne zmiany w plikach trzeba też przenosić przy każdej aktualizacji szablonu.

**To nie jest porada prawna.** Wzory pomagają nie zapomnieć o ważnych punktach, ale nie
gwarantują zgodności z prawem. Przed otwarciem sklepu sprawdź teksty sam albo z prawnikiem.
To, czy możesz sprzedawać bez firmy (np. w ramach działalności nierejestrowanej), jakie masz
obowiązki podatkowe i co musi być w regulaminie, musisz ustalić samodzielnie.

## 8. Gdzie co zmienić

| Chcę zmienić | Gdzie |
|---|---|
| nazwę sklepu na stronie | panel: Ustawienia sklepu → Sklep → Nazwa sklepu |
| nazwę w e-mailach | `.env`: `SITE_NAME`, potem ponowne uruchomienie |
| logo | panel: Ustawienia sklepu → Sklep → Logo |
| kolor przycisków, motyw | panel: Ustawienia sklepu → Wygląd |
| e-mail i telefon kontaktowy, Discord, Instagram, czas odpowiedzi | panel: Ustawienia sklepu → Sklep |
| adres, na który przychodzą powiadomienia o zamówieniach | panel: Ustawienia sklepu → Sklep → E-mail kontaktowy |
| czas realizacji | panel: Ustawienia sklepu → Sklep → Czas realizacji |
| dane sprzedawcy w stopce, regulaminie i polityce prywatności | panel: Ustawienia sklepu → Sprzedawca |
| numer rachunku, telefon BLIK | panel: Ustawienia sklepu → Płatności |
| dni na odstąpienie, koszt odesłania, adres do zwrotów, data regulaminu | panel: Ustawienia sklepu → Zwroty i dokumenty |
| ceny i sposoby dostawy, miejsce odbioru osobistego | panel: Ustawienia → Dostawy |
| próg darmowej dostawy | panel: Ustawienia sklepu → Dostawa |
| produkty, zdjęcia, modele 3D | panel: Katalog → Produkty, Zdjęcia i pliki, Modele 3D |
| kolory filamentu, rozmiary, „chwilowo brak”, stan szpul | panel: Katalog → Filamenty i rozmiary |
| kategorie | panel: Katalog → Kategorie |
| pytania na stronie głównej | panel: Treść → Pytania |
| kolejnego administratora | panel: Sprzedaż → Klienci, pole Uprawnienia; albo `corepack pnpm admin:utworz` |
| swoje hasło | panel: ikona konta, strona `/admin/account` |
| stały tekst regulaminu, polityki prywatności, zwrotów, kontaktu | pliki w `src/app/(app)/…/page.tsx` (punkt 7) |
| płatność online | `.env`: `STRIPE_*` ([PLATNOSCI-KROK-PO-KROKU.md](PLATNOSCI-KROK-PO-KROKU.md)) |
| poczta | `.env`: `SMTP_*` ([WDROZENIE.md](WDROZENIE.md#poczta)) |
| po ilu dniach anulować nieopłacony przelew | `.env`: `PRZELEW_DNI_NA_WPLATE` |
| hasło i podtytuł strony głównej, „O pracowni”, zasięg wysyłki, dzienna wydajność druku | panel: Ustawienia sklepu → Treści sklepu ([OBSLUGA-SKLEPU.md](OBSLUGA-SKLEPU.md#treści-sklepu)) |
| powiadomienia na Discordzie | panel: Ustawienia sklepu → Powiadomienia |
| przerwa (urlop) | panel: Ustawienia sklepu → Przerwa |
| druk z pliku klienta | panel: Ustawienia sklepu → Druk z pliku i Treści sklepu |
| licznik limitu sprzedaży bez firmy | panel: Ustawienia sklepu → Bez firmy |
| własny napis na produkcie, waga sztuki | panel: produkt, zakładka Druk 3D |
| kody na darmową dostawę | panel: Sprzedaż → Kody rabatowe |

Codzienną obsługę (zamówienia, wysyłki, filament, opinie, zapytania o druk, kopia z panelu) opisuje
[OBSLUGA-SKLEPU.md](OBSLUGA-SKLEPU.md).

## 9. Próba generalna

Zanim wpuścisz klientów, przejdź całą drogę zamówienia sam. Ważne: **zamówień nie da się usunąć**,
nawet z panelu. Zamówienia próbne zostaną w bazie i wliczą się do przychodu na pulpicie, jeśli
oznaczysz je jako opłacone. Dlatego pełną próbę najlepiej zrobić na komputerze, a na serwerze tylko
krótką (krok 9 poniżej).

**Przed próbą zrób kopię.** Zatrzymaj `dev` (Ctrl+C) i wpisz `corepack pnpm backup`. Kopia trafi do
katalogu `kopie\`. Jeśli potem zechcesz przenieść sklep na serwer bez zamówień próbnych, odtworzysz
z niej stan sprzed prób (docs/WDROZENIE.md, „Kopie zapasowe”, „Odtwarzanie”), ale stracisz też
zmiany wprowadzone po kopii.

Widok zamówienia w panelu pokazuje na górze podsumowanie, przyciski zmiany stanu i notatkę
wewnętrzną. Surowe pola zamówienia (także dane dla operatora płatności) są niżej, w zwiniętej sekcji
„Dane techniczne”. Zwykle nie trzeba tam zaglądać.

Na komputerze bez ustawionej poczty e-maile nie wychodzą: ich pełna treść pojawia się w oknie
PowerShella, w którym działa `corepack pnpm dev`. Jeśli chcesz dostać je naprawdę, wpisz do `.env`
ustawienia poczty (docs/WDROZENIE.md, „Poczta”).

1. **Dane do przelewu i Twój e-mail.** W panelu, w Ustawieniach sklepu, wpisz w zakładce Płatności
   odbiorcę z numerem rachunku albo telefon do BLIK-a (punkt 5), a w zakładce Sklep swój adres
   w polu „E-mail kontaktowy” (punkt 4). Bez danych do przelewu sklep nie pokaże tej płatności,
   a bez płatności online napisze „Sklep chwilowo nie przyjmuje zamówień”.
2. **Zamówienie przelewem.** Otwórz sklep w oknie prywatnym przeglądarki (Ctrl+Shift+N). Dodaj
   produkt do koszyka, przejdź do zamówienia, podaj swój e-mail, wybierz „Przelew lub BLIK na
   telefon” i kliknij „Zamawiam i płacę”. Zobaczysz numer zamówienia, stan „czeka na płatność”
   i dane do przelewu. Klient dostaje e-mail „Zamówienie <numer> — <nazwa>” z tymi danymi i linkiem
   do stanu zamówienia.
3. **E-mail do Ciebie.** Na „E-mail kontaktowy” przychodzi „Nowe zamówienie <numer>: <kwota>”
   z pozycjami, sposobem płatności i linkiem do zamówienia w panelu. Bez poczty zobaczysz go
   w oknie PowerShella, tak jak e-mail do klienta.
4. **Wpłata.** W panelu otwórz Sprzedaż → Zamówienia (albo pulpit, „Zamówienia do obsłużenia”),
   kliknij zamówienie i przycisk „Oznacz jako opłacone”. Panel zapyta: „Potwierdzasz, że wpłata
   <kwota> za <numer> jest na koncie?”. W prawdziwym sklepie porównujesz to z wyciągiem z banku;
   tu kliknij „Tak, wpłata jest na koncie”. Tego kroku nie da się cofnąć. Klient dostaje e-mail
   „Płatność za zamówienie <numer> przyjęta”.
5. **Druk.** Na pulpicie zamówienie pojawia się w „Kolejce druku” z kolorem i rozmiarem. W zamówieniu
   kliknij „Oznacz: w druku”. Ten krok nie wysyła e-maila.
6. **Wysyłka.** Kliknij „Oznacz jako wysłane”, wpisz przewoźnika i numer przesyłki, potem „Oznacz jako
   wysłane i powiadom klienta”. Numer przesyłki to co najmniej 6 liter, cyfr lub myślników (spacje
   wolno, ale się nie liczą); możesz go też pominąć. Klient dostaje e-mail „Zamówienie <numer>
   zostało wysłane” z numerem przesyłki. Wysłanego zamówienia nie da się już anulować.
7. **Strona zamówienia.** Otwórz link z e-maila. Ma pokazywać aktualny stan.
8. **Płatność online w trybie testowym.** Wpisz testowe klucze Stripe
   ([PLATNOSCI-KROK-PO-KROKU.md](PLATNOSCI-KROK-PO-KROKU.md), część 2), złóż zamówienie z płatnością
   „Karta, BLIK lub Przelewy24” i zapłać testową kartą Stripe. Po powrocie do sklepu stan zmieni się
   na „opłacone” sam, zwykle w ciągu kilku sekund. Na komputerze bez Stripe możesz zamiast tego włączyć
   płatność testową (`PLATNOSCI_TESTOWE=1` i `PLATNOSCI_TESTOWE_SEKRET` w `.env`): pojawi się
   „Płatność testowa”, a na jej stronie przyciski „Zapłać” i „Odrzuć płatność” oraz odnośnik „Wróć do
   sklepu bez płacenia”. Sprawdź przy okazji powrót do płatności: kliknij ten odnośnik, a na stronie
   zamówienia „Zapłać teraz”. Wrócisz do tej samej płatności. Zamówienie opłacane online, które czeka
   na operatora płatności, nie trafia na listę „Zamówienia do obsłużenia”, bo nie masz przy nim nic
   do zrobienia.
9. **Krótka próba na serwerze.** Po wdrożeniu złóż jedno zamówienie przelewem na swój e-mail.
   Sprawdź, czy doszły oba e-maile: do klienta i „Nowe zamówienie …” na e-mail kontaktowy. Potem
   anuluj zamówienie w panelu („Anuluj zamówienie”, potem „Tak, anuluj zamówienie”). Klient dostaje
   wtedy e-mail o anulowaniu.

Na koniec przejrzyj listę „Zanim wpuścisz klientów” na pulpicie. Wszystkie punkty poza informacyjnymi
powinny być gotowe.
