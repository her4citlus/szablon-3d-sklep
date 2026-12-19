<div align="center">

# Sklep z wydrukami 3D

Darmowy szablon sklepu internetowego dla osób, które sprzedają rzeczy drukowane w 3D.
Klient wybiera produkt, kolor filamentu i rozmiar, a Ty obsługujesz wszystko w polskim panelu.

[![Licencja AGPL-3.0](https://img.shields.io/badge/licencja-AGPL--3.0-blue)](LICENSE)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![Payload CMS 3](https://img.shields.io/badge/Payload_CMS-3-black?logo=payloadcms&logoColor=white)](https://payloadcms.com)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![SQLite](https://img.shields.io/badge/SQLite-baza_w_jednym_pliku-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org)
[![Node.js 22 | 24 | 26](https://img.shields.io/badge/Node.js-22_%7C_24_%7C_26-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![Discord](https://img.shields.io/badge/Discord-do%C5%82%C4%85cz-5865F2?logo=discord&logoColor=white)](https://discord.gg/JHchFkst7j)

<img src="docs/zrzuty/pokazowe.jpg" alt="Sklep z wydrukami 3D: strona główna, panel sprzedawcy, widok na telefonie i tryb nocny" width="900">

</div>

## Spis treści

- [Dołącz do Discorda](#dołącz-do-discorda)
- [Co dostajesz](#co-dostajesz)
- [Zrzuty ekranu](#zrzuty-ekranu)
- [Szybki start](#szybki-start)
- [Plik `.env`](#plik-env)
- [Pierwsze kroki po instalacji](#pierwsze-kroki-po-instalacji)
- [Płatności](#płatności)
- [Wystawienie sklepu w internecie](#wystawienie-sklepu-w-internecie)
- [Aktualizacja szablonu](#aktualizacja-szablonu)
- [Dla programistów](#dla-programistów)
- [Dokumentacja](#dokumentacja)
- [Uwaga prawna](#uwaga-prawna)
- [Licencja](#licencja)
- [Pomoc i społeczność](#pomoc-i-społeczność)

## Dołącz do Discorda

> **[discord.gg/JHchFkst7j](https://discord.gg/JHchFkst7j)**
>
> Na Discordzie pomożemy przy instalacji, odpowiemy na pytania o szablon i chętnie zobaczymy Twój
> sklep, gdy go uruchomisz. Prosząc o pomoc, wklej tylko komunikat błędu. **Nigdy nie wklejaj pliku
> `.env`** ani jego fragmentów: są w nim sekret sklepu, hasła do poczty i klucze płatności.

## Co dostajesz

Sklep to jedna aplikacja (Next.js i Payload CMS) z bazą danych w jednym pliku (SQLite). Nie
potrzebuje osobnego serwera bazy danych. Po instalacji możesz wgrać sklep pokazowy „Warstwa”
(8 produktów ze zdjęciami i modelami 3D, 12 kolorów, 3 sposoby dostawy) i podmienić go na swój.

### Sklep dla klienta

- Katalog z kategoriami, wyszukiwarką, filtrem materiału i sortowaniem.
- Strona produktu z modelem 3D, który klient obraca myszką albo palcem (plik GLB), i zdjęciami
  przypisanymi do każdego koloru.
- Warianty: kolor filamentu i rozmiar z dopłatą. Cenę zawsze liczy serwer.
- Własny napis na produkcie (np. imię na breloku), jeśli go włączysz.
- Koszyk i zamówienie bez zakładania konta albo z kontem klienta: zapisane adresy, lista zamówień,
  podpowiedź adresu z poprzedniego zamówienia.
- Dostawy z cenami, paczkomat z kodem punktu, odbiór osobisty, darmowa dostawa od wybranej kwoty.
- Kody na darmową dostawę (np. dla osób z Twojego Discorda).
- Strona stanu zamówienia z numerem przesyłki i odnośnikiem „Śledź przesyłkę”.
- Opinie kupujących: formularz dostaje tylko osoba, która kupiła produkt, a Ty zatwierdzasz opinię
  przed publikacją.
- Druk z własnego pliku: klient wgrywa model STL lub 3MF (do 20 MB), wybiera materiał, kolor
  i liczbę sztuk, a Ty odpisujesz z wyceną.
- Tryb nocny: przełącznik w stopce sklepu.
- Regulamin, polityka prywatności, zwroty i kontakt, które same biorą dane sprzedawcy, terminy
  i adresy z ustawień w panelu (to wzór, patrz [Uwaga prawna](#uwaga-prawna)).
- E-maile do klienta o każdej zmianie stanu zamówienia.

### Panel sprzedawcy

- Panel po polsku pod adresem `/admin`. Kwoty wpisujesz w złotych, np. `49,50`.
- Pulpit „Dziś”: kafelki ze stanami zamówień, zamówienia do obsłużenia i lista „Zanim wpuścisz
  klientów”, która sama sprawdza, czego brakuje w ustawieniach.
- Kolejka druku: co wydrukować, w jakim kolorze i rozmiarze, z szacunkiem zużycia filamentu.
- Zmiana stanu zamówienia przyciskami: opłacone, w druku, wysłane (z numerem przesyłki
  w e-mailu do klienta).
- E-mail do Ciebie o każdym nowym zamówieniu i opcjonalnie wiadomość na kanale Discorda.
- Stan szpul filamentu i oznaczenie koloru jako „chwilowo brak”.
- Przewidywany dzień wysyłki liczony z kolejki druku, rachunek do druku, przerwa (urlop).
- Statystyki: przychód z 7 i 30 dni, co się sprzedaje, przychód miesiąc do miesiąca.
- Licznik limitu przychodu przy sprzedaży bez firmy (działalność nierejestrowana).
- Eksport zamówień do pliku CSV (Excel, LibreOffice, Arkusze Google).
- Kopia zapasowa bazy jednym przyciskiem; pełna kopia z plikami jednym poleceniem.

### Płatności i bezpieczeństwo

- Przelew lub BLIK na telefon (wpłatę potwierdzasz Ty) i płatność online przez Stripe: karta,
  BLIK, Przelewy24. Szczegóły w części [Płatności](#płatności).
- Stan „Opłacone” ustawia tylko Stripe (po sprawdzeniu podpisu, kwoty i waluty) albo Ty w panelu.
  Klient nie oznaczy zamówienia jako opłacone sam.
- Lista „Płatności do sprawdzenia”, gdy operator płatności nie odpowiedział albo kwota się nie
  zgadza.
- Konta administratora nie da się założyć w przeglądarce, tylko poleceniem w terminalu (istniejące
  konto może dostać uprawnienia od innego administratora w panelu). Hasło administratora ma co
  najmniej 12 znaków i nie może być z listy popularnych.
- Limity prób przy logowaniu, rejestracji, resecie hasła, zamówieniach i kodach.
- Sklep w trybie produkcyjnym nie wystartuje z włączoną płatnością testową, bez sekretu w `.env`
  ani (pod `https://`) bez ustawienia `ZAUFANE_PROXY`. Polecenie `corepack pnpm sprawdz-wdrozenie`
  sprawdza konfigurację przed startem.
- Pliki z zapytań o druk widzi tylko zalogowany administrator.
- Znane ograniczenia są opisane wprost w
  [docs/WDROZENIE.md](docs/WDROZENIE.md#ograniczenia-o-których-warto-wiedzieć).

### Technicznie

- Next.js 16, Payload CMS 3 z wtyczką ecommerce, TypeScript, SQLite w pliku `dane/sklep.db`.
- Kreator pierwszego uruchomienia: jedno polecenie instaluje biblioteki, tworzy `.env`, bazę i konto
  administratora.
- Zmiany bazy przez wersjonowane migracje i polecenie `corepack pnpm aktualizuj` (z kopią bazy przed
  zmianą).
- Mapa witryny `/sitemap.xml`, `robots.txt`, zakładka SEO przy produkcie.
- Instrukcja wdrożenia na serwer z Ubuntu lub Debianem (Caddy i HTTPS) oraz pliki do Dockera.

## Zrzuty ekranu

Wszystkie zrzuty pochodzą ze sklepu pokazowego „Warstwa” z danymi przykładowymi.

### Sklep

<table>
  <tr>
    <td colspan="2"><img src="docs/zrzuty/strona-glowna.jpg" alt="Strona główna sklepu pokazowego Warstwa: duży nagłówek, wazon na pomarańczowym tle i próbki kolorów filamentu"></td>
  </tr>
  <tr>
    <td colspan="2" align="center">Strona główna</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/zrzuty/katalog.jpg" alt="Katalog: osiem produktów z cenami, próbkami kolorów, filtrami kategorii i materiału oraz wyszukiwarką"></td>
    <td width="50%"><img src="docs/zrzuty/produkt-podglad-3d.jpg" alt="Strona produktu Wazon Spirala: obracany model 3D, wybór koloru filamentu i rozmiaru z dopłatą"></td>
  </tr>
  <tr>
    <td align="center">Katalog z filtrami i wyszukiwarką</td>
    <td align="center">Produkt z podglądem 3D, kolorem i rozmiarem</td>
  </tr>
  <tr>
    <td><img src="docs/zrzuty/zamowienie-z-kodem.jpg" alt="Formularz zamówienia: dane kontaktowe, adres, wybór dostawy z przekreśloną ceną po wpisaniu kodu na darmową dostawę"></td>
    <td><img src="docs/zrzuty/zamowienie-sledzenie.jpg" alt="Strona wysłanego zamówienia: kroki opłacone, w druku, wysłane, numer przesyłki i odnośnik do śledzenia, formularz opinii"></td>
  </tr>
  <tr>
    <td align="center">Zamówienie z kodem na darmową dostawę</td>
    <td align="center">Wysłane zamówienie ze śledzeniem przesyłki</td>
  </tr>
  <tr>
    <td><img src="docs/zrzuty/druk-z-pliku.jpg" alt="Formularz druku z własnego pliku: plik STL, materiał i kolor, liczba sztuk, uwagi"></td>
    <td><img src="docs/zrzuty/tryb-nocny.jpg" alt="Strona produktu w trybie nocnym: ciemne tło, pomarańczowy wazon i żółty przycisk dodania do koszyka"></td>
  </tr>
  <tr>
    <td align="center">Zapytanie o wycenę druku z własnego pliku</td>
    <td align="center">Tryb nocny</td>
  </tr>
</table>

### Na telefonie

<p align="center">
  <img src="docs/zrzuty/telefon-strona-glowna.jpg" alt="Strona główna sklepu na telefonie" width="300">
  &nbsp;&nbsp;
  <img src="docs/zrzuty/telefon-produkt.jpg" alt="Strona produktu Brelok Heks na telefonie z modelem 3D i wyborem koloru" width="300">
</p>

### Panel

<table>
  <tr>
    <td colspan="2"><img src="docs/zrzuty/panel-pulpit.jpg" alt="Pulpit panelu Dziś: kafelki z liczbą zamówień w każdym stanie i lista zamówień do obsłużenia z przyciskami"></td>
  </tr>
  <tr>
    <td colspan="2" align="center">Pulpit „Dziś”: stany zamówień i to, co czeka na Ciebie</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/zrzuty/panel-kolejka-druku.jpg" alt="Kolejka druku z produktami, kolorami i rozmiarami, szacunek zużycia filamentu i przychód z opłaconych zamówień"></td>
    <td width="50%"><img src="docs/zrzuty/panel-zamowienie.jpg" alt="Szczegóły zamówienia w panelu: przyciski zmiany stanu, kwota, płatność, klient, dostawa, pozycje i historia zmian"></td>
  </tr>
  <tr>
    <td align="center">Kolejka druku, filament i przychód</td>
    <td align="center">Zamówienie: zmiana stanu przyciskami</td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/zrzuty/panel-produkty.jpg" alt="Lista produktów w panelu ze zdjęciem, ceną, kategorią i stanem publikacji"></td>
  </tr>
  <tr>
    <td colspan="2" align="center">Lista produktów</td>
  </tr>
</table>

## Szybki start

Ta część prowadzi od zera do sklepu działającego na Twoim komputerze. Zajmuje zwykle kilkanaście
minut, z czego większość to pobieranie bibliotek.

### Czego potrzebujesz

- Komputer z Windowsem 10 lub 11, macOS albo Linuksem, około 3 GB wolnego miejsca i internet.
- **Node.js** w wersji 22 (od 22.23.5), 24 (od 24.22.3) albo 26 (od 26.13.1). Serie 23 i 25 nie są
  obsługiwane. Node.js to program, który uruchamia sklep. Wejdź na [nodejs.org](https://nodejs.org),
  pobierz wersję oznaczoną **LTS** i zainstaluj z domyślnymi ustawieniami. Po instalacji **zamknij
  wszystkie okna terminala i otwórz nowe**: stare okno nie zna jeszcze nowego programu.
- **Git** (opcjonalnie) do pobrania kodu: [git-scm.com](https://git-scm.com). Bez gita pobierzesz
  kod jako ZIP.
- **pnpm nie instalujesz osobno.** Uruchamia go corepack, mały program dołączany do Node.js.
  Dlatego każde polecenie w tej instrukcji zaczyna się od `corepack pnpm`. Corepack sam pobierze
  właściwą wersję pnpm.

### Start na własnym komputerze

Poniżej polecenia dla Windowsa. Wpisujesz je w PowerShellu (menu Start, wpisz „PowerShell”, Enter)
i każde zatwierdzasz Enterem. Na macOS i Linuksie kroki są te same, różnice są w części
[Linux i macOS](#linux-i-macos).

**1. Sprawdź Node.js i corepack.**

```powershell
node --version
```

Powinien pojawić się numer wersji, np. `v24.22.3`. Potem:

```powershell
corepack --version
```

Jeśli PowerShell pisze, że nie zna polecenia `corepack` (nowsze wydania Node.js nie mają go
w zestawie), doinstaluj go:

```powershell
npm install -g corepack
```

**2. Pobierz kod sklepu.** W ścieżce nie może być spacji ani polskich znaków: katalog w rodzaju
`Pulpit\mój sklep` potrafi zepsuć instalację. Najprościej użyć katalogu
`C:\sklep`.

Z gitem:

```powershell
git clone https://github.com/her4citlus/szablon-3d-sklep.git C:\sklep
```

Bez gita: na stronie repozytorium kliknij zielony przycisk **Code**, potem **Download ZIP**,
rozpakuj plik (prawy przycisk, „Wyodrębnij wszystko”) i przenieś zawartość do `C:\sklep`.

**3. Przejdź do katalogu sklepu.**

```powershell
cd C:\sklep
```

Sprawdź, czy jesteś we właściwym miejscu:

```powershell
Test-Path package.json
```

Ma się pojawić `True`. Jeśli jest `False`, ZIP rozpakował się z dodatkowym katalogiem w środku.
Wejdź do niego (`cd` i nazwa katalogu) albo przenieś jego zawartość piętro wyżej.

**4. Uruchom kreator.**

```powershell
corepack pnpm pierwszy-start
```

Przy pierwszym uruchomieniu corepack może zapytać, czy pobrać pnpm. Wpisz `Y` i Enter. Kreator
robi po kolei:

- sprawdza wersję Node.js;
- instaluje biblioteki (kilka minut);
- tworzy plik ustawień `.env` z losowym sekretem sklepu (istniejącego pliku `.env` nigdy nie
  zmienia), więc nie musisz go zakładać sam;
- tworzy bazę `dane/sklep.db`;
- pyta o **adres e-mail i hasło administratora**. Hasło: co najmniej 12 znaków, nie popularne,
  inne niż e-mail. Wpisywanych znaków nie widać, to normalne. Hasło nie trafia do żadnego pliku,
  więc zapamiętaj je albo zapisz w menedżerze haseł;
- pyta: „Wgrać produkty pokazowe?”. Jeśli zaczynasz, naciśnij Enter (tak): zobaczysz gotowy sklep
  „Warstwa” i potem podmienisz go na swój;
- na końcu wypisuje, co dalej.

Kreator możesz uruchomić ponownie: pomija to, co już zrobione.

**5. Uruchom sklep.**

```powershell
corepack pnpm dev
```

Po kilkunastu sekundach pojawi się `Ready`. Okna nie zamykaj, dopóki pracujesz ze sklepem.
Zatrzymujesz go klawiszami Ctrl+C.

**6. Otwórz sklep i panel.** W przeglądarce wpisz dokładnie:

| Co               | Adres                                                     |
| ---------------- | --------------------------------------------------------- |
| Sklep            | `http://localhost:3210`                                   |
| Panel sprzedawcy | `http://localhost:3210/admin` (e-mail i hasło z kreatora) |

Używaj adresu z `localhost`, a nie `127.0.0.1`: logowanie działa tylko z adresu zapisanego
w `NEXT_PUBLIC_SERVER_URL` w pliku `.env`. Pierwsze otwarcie każdej strony w tym trybie trwa
dłużej (nawet kilkadziesiąt sekund), bo sklep dopiero ją przygotowuje.

Kolejne konto administratora założysz poleceniem `corepack pnpm admin:utworz` (zapyta o e-mail
i hasło) albo w panelu: Sprzedaż → Klienci, pole Uprawnienia.

> [!WARNING]
> **Tryb `dev` jest tylko dla Ciebie.** `corepack pnpm dev` słucha wyłącznie na tym komputerze
> i tak ma zostać. Nie wystawiaj go do internetu ani tunelem (ngrok, Cloudflare Tunnel i podobne),
> ani przekierowaniem portu na routerze. Tryb `dev` pokazuje szczegóły błędów, a z włączoną
> płatnością testową każdy mógłby „opłacić” zamówienie bez pieniędzy. Sklep dla klientów stawiasz
> na serwerze: [Wystawienie sklepu w internecie](#wystawienie-sklepu-w-internecie).

### Linux i macOS

Polecenia `corepack pnpm …` są takie same. Różnią się tylko polecenia powłoki:

```bash
git clone https://github.com/her4citlus/szablon-3d-sklep.git ~/sklep
cd ~/sklep
ls package.json
corepack pnpm pierwszy-start
corepack pnpm dev
```

Jeśli `corepack` nie jest dostępny, doinstaluj go: `npm install -g corepack` (na Linuksie
czasem z `sudo`). Kreator był dotąd sprawdzany na Windowsie 11; jeśli na macOS albo Linuksie
coś pójdzie inaczej, napisz na [Discordzie](https://discord.gg/JHchFkst7j) albo w
[Issues](https://github.com/her4citlus/szablon-3d-sklep/issues).

### Następnym razem

Wystarczą dwa polecenia w nowym oknie terminala:

```powershell
cd C:\sklep
corepack pnpm dev
```

### Coś nie działa?

<details>
<summary><code>uruchamianie skryptów jest wyłączone w tym systemie</code> przy <code>corepack</code> albo <code>npm</code></summary>

To blokada skryptów w PowerShellu. Wpisz to samo polecenie z końcówką `.cmd`, np.
`corepack.cmd pnpm pierwszy-start` albo `npm.cmd install -g corepack`.

</details>

<details>
<summary><code>node</code> albo <code>corepack</code> „nie jest rozpoznawany”</summary>

Otwórz nowe okno PowerShella po instalacji Node.js. Jeśli nie pomoże, uruchom komputer ponownie.
Gdy brakuje tylko `corepack`, doinstaluj go: `npm install -g corepack`.

</details>

<details>
<summary>Logowanie do panelu nie działa, strona wraca do formularza</summary>

Otwórz panel przez `http://localhost:3210/admin`, a nie przez `127.0.0.1`. Sklep przyjmuje
logowanie tylko z adresu zapisanego w `NEXT_PUBLIC_SERVER_URL` w pliku `.env`.

</details>

<details>
<summary><code>EADDRINUSE</code> albo „port 3210 zajęty”</summary>

Sklep już działa w innym oknie. Zamknij tamto okno albo uruchom sklep na innym porcie, np.
`corepack pnpm dev -p 3214`, i w pliku `.env` zmień `NEXT_PUBLIC_SERVER_URL` na
`http://localhost:3214` (inaczej logowanie do panelu nie zadziała). Kreator może od razu wpisać
inny adres: PowerShell `$env:KREATOR_ADRES="http://localhost:3214"`, potem
`corepack pnpm pierwszy-start`.

</details>

<details>
<summary>Przy zamówieniu „Sklep chwilowo nie przyjmuje zamówień”</summary>

Sklep nie ma żadnej płatności albo żadnego sposobu dostawy. Po wgraniu danych pokazowych danych
do przelewu nie ma wcale. W panelu: Ustawienia sklepu, zakładka Płatności, wpisz odbiorcę
z numerem rachunku albo telefon do BLIK-a. Sposoby dostawy są w Ustawienia → Dostawy.

</details>

<details>
<summary>Kreator: <code>Plik .env już jest, ale wymaga poprawki</code> albo <code>Brak PAYLOAD_SECRET w pliku .env</code></summary>

W `.env` brakuje sekretu sklepu. Zmień nazwę pliku `.env` na np. `.env.stary` i uruchom kreator
ponownie albo wpisz sekret ręcznie (punkt 3 w części [Jeśli wolisz ręcznie](#jeśli-wolisz-ręcznie)).

</details>

<details>
<summary>Kreator albo <code>admin:utworz</code> odrzuca hasło</summary>

Hasło jest za krótkie (minimum 12 znaków), popularne albo takie samo jak e-mail. Kreator pozwala
spróbować jeszcze raz. Panel celowo nie zakłada konta administratora w przeglądarce: konto tworzy
kreator albo `corepack pnpm admin:utworz`.

</details>

<details>
<summary><code>WARN Unsupported engine</code> albo <code>[UWAGA] Node.js … jest starszy niż zalecany</code></summary>

Masz starszy Node.js 22 niż zalecany. Sklep zadziała, ale przy okazji zainstaluj aktualną wersję
LTS z [nodejs.org](https://nodejs.org).

</details>

### Jeśli wolisz ręcznie

Kreator wykonuje za Ciebie poniższe polecenia. Możesz je wpisać sam, w katalogu sklepu:

1. `corepack pnpm install`: biblioteki.
2. `Copy-Item .env.example .env` (Linux i macOS: `cp .env.example .env`): plik ustawień.
3. `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`: sekret sklepu.
   Otwórz `.env` (np. `notepad .env`) i wklej wynik po `PAYLOAD_SECRET=` (bez spacji
   i cudzysłowów). Na Windowsie sprawdź, czy plik nazywa się `.env`, a nie `.env.txt`
   (`Get-ChildItem -Force`).
4. `corepack pnpm aktualizuj`: tworzy bazę `dane/sklep.db`. Na końcu pojawia się „Gotowe. Baza
   sklepu jest aktualna”.
5. `corepack pnpm admin:utworz`: konto administratora; zapyta o e-mail i hasło (min. 12 znaków).
6. `corepack pnpm seed`: produkty pokazowe (opcjonalnie). Polecenie można powtórzyć, nic się nie
   zdubluje.
7. `corepack pnpm dev`: start.

Starsza droga przez `SEED_ADMIN_EMAIL` i `SEED_ADMIN_PASSWORD` w `.env` (konto tworzone przez
`seed`) nadal działa, ale hasło zostaje wtedy w pliku. Panel pokazuje ostrzeżenie, dopóki nie
zmienisz hasła i nie wyczyścisz tej zmiennej.

## Plik `.env`

Plik `.env` trzyma ustawienia, których nie ma w panelu. Każda zmienna ma opis w `.env.example`.
Najważniejsze:

| Zmienna                                         | Na komputerze                           | Na serwerze                            | Do czego                                                 |
| ----------------------------------------------- | --------------------------------------- | -------------------------------------- | -------------------------------------------------------- |
| `PAYLOAD_SECRET`                                | obowiązkowa (wpisuje ją kreator)        | obowiązkowa, min. 32 znaki, nowa       | podpis logowania; zmiana wyloguje wszystkich             |
| `NEXT_PUBLIC_SERVER_URL`                        | zostaw `http://localhost:3210`          | obowiązkowa: `https://twoja-domena.pl` | linki w e-mailach, ochrona logowania                     |
| `DATABASE_URL`                                  | zostaw                                  | zostaw                                 | plik bazy, domyślnie `dane/sklep.db`                     |
| `SITE_NAME`                                     | dowolna                                 | wpisz nazwę sklepu                     | nazwa w e-mailach (nadawca, temat, podpis)               |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`       | najlepiej puste (konto zakłada kreator) | puste                                  | konto tworzone przez `seed` (starsza droga)              |
| `ADMIN_EMAIL`, `ADMIN_HASLO`                    | opcjonalne                              | najlepiej puste                        | konto dla `admin:utworz`; puste = polecenie zapyta       |
| `ZAUFANE_PROXY`                                 | `0`                                     | `1` za Caddy lub Nginx                 | skąd sklep bierze adres klienta do limitów prób          |
| `SMTP_*`                                        | opcjonalne                              | potrzebne, żeby e-maile wychodziły     | poczta                                                   |
| `STRIPE_*`                                      | puste                                   | klucze testowe, potem produkcyjne      | płatność online                                          |
| `PLATNOSCI_TESTOWE`, `PLATNOSCI_TESTOWE_SEKRET` | do prób (sekret wpisuje kreator)        | **nie wpisuj** `PLATNOSCI_TESTOWE`     | udawana bramka płatności                                 |
| `PRZELEW_DNI_NA_WPLATE`                         | opcjonalna                              | opcjonalna                             | po ilu dniach anulować nieopłacony przelew (domyślnie 7) |
| `DOMENA`                                        | nie dotyczy                             | tylko przy Dockerze                    | domena dla Caddy w `docker-compose.yml`                  |

**Nazwa sklepu jest w dwóch miejscach.** Nazwę, którą klient widzi na stronie, w tytule karty
i w regulaminie, ustawiasz w panelu: Ustawienia sklepu, zakładka Sklep, pole „Nazwa sklepu”.
`SITE_NAME` z `.env` trafia tylko do e-maili i do podpowiedzi tytułu w zakładce SEO produktu.
Wpisz w obu miejscach to samo.

Po każdej zmianie `.env` zatrzymaj sklep (Ctrl+C) i uruchom go ponownie. Na komputerze bez
ustawionej poczty e-maile nie wychodzą: ich pełna treść pojawia się w oknie, w którym działa
`corepack pnpm dev`.

## Pierwsze kroki po instalacji

Po zalogowaniu do panelu zacznij od pulpitu „Dziś”: lista „Zanim wpuścisz klientów” pokazuje, czego
jeszcze brakuje, i ma odnośniki do właściwych ekranów. Kolejność, która sprawdza się na początek:

1. **Dane pokazowe.** Obejrzyj gotowy produkt (np. „Wazon Spirala”) jako wzór, potem usuń albo
   podmień dane pokazowe na swoje
   ([PIERWSZE-KROKI.md, punkt 1](docs/PIERWSZE-KROKI.md#1-dane-pokazowe-zostawić-podmienić-czy-zacząć-od-zera)).
2. **Kolory filamentu i rozmiary**, potem **produkty** ze zdjęciami i modelami 3D
   ([punkty 2 i 3](docs/PIERWSZE-KROKI.md#2-kolory-filamentu-i-rozmiary)).
3. **Nazwa, logo, kolor akcentu, e-mail kontaktowy** (na niego przychodzą powiadomienia
   o zamówieniach) ([punkt 4](docs/PIERWSZE-KROKI.md#4-wygląd-nazwa-logo-kolor)).
4. **Dane sprzedawcy i dane do przelewu.** Po wgraniu danych pokazowych sprzedawcą jest „Perun
   Przykładowy — dane przykładowe”, a danych do przelewu nie ma
   ([punkt 5](docs/PIERWSZE-KROKI.md#5-dane-sprzedawcy-i-dane-do-przelewu)).
5. **Dostawy i ceny**, darmowa dostawa od kwoty ([punkt 6](docs/PIERWSZE-KROKI.md#6-dostawy-i-ceny)).
6. **Regulamin, polityka prywatności, zwroty**: przeczytaj je na stronie sklepu i wpisz datę
   obowiązywania ([punkt 7](docs/PIERWSZE-KROKI.md#7-regulamin-polityka-prywatności-zwroty)).
7. **Płatności**: przelew od razu, Stripe później
   ([PLATNOSCI-KROK-PO-KROKU.md](docs/PLATNOSCI-KROK-PO-KROKU.md)).
8. **Próba generalna**: przejdź całą drogę zamówienia sam
   ([punkt 9](docs/PIERWSZE-KROKI.md#9-próba-generalna)).

Dobre wybory na początek:

- Na komputerze sprawdzaj zamówienia przelewem. Stripe włącz dopiero na serwerze, najpierw
  z kluczami testowymi.
- Zanim złożysz próbne zamówienia, zrób kopię: `corepack pnpm backup` (przy zatrzymanym
  `corepack pnpm dev`). Zamówień nie da się usunąć, a z kopii odtworzysz stan sprzed prób.
- Pocztę na serwerze ustaw przez usługę do wysyłki e-maili albo skrzynkę w swojej domenie, nie przez
  prywatną skrzynkę ([WDROZENIE.md, „Poczta”](docs/WDROZENIE.md#poczta)).

Codzienną obsługę (zamówienia, wysyłki, filament, opinie, kody, druk z pliku, przerwa, kopia
z panelu) opisuje [docs/OBSLUGA-SKLEPU.md](docs/OBSLUGA-SKLEPU.md).

## Płatności

| Sposób                      | Co klient widzi                                               | Kto potwierdza wpłatę            | Co trzeba ustawić                                           |
| --------------------------- | ------------------------------------------------------------- | -------------------------------- | ----------------------------------------------------------- |
| Przelew lub BLIK na telefon | dane do przelewu po złożeniu zamówienia i w e-mailu           | Ty, przyciskiem w panelu         | odbiorcę z numerem rachunku albo telefon do BLIK-a w panelu |
| Stripe                      | „Karta, BLIK lub Przelewy24”, płatność na stronie Stripe      | Stripe, automatycznie            | konto Stripe, dwa klucze w `.env` i punkt odbioru webhooka  |
| Płatność testowa            | „Płatność testowa” z przyciskami „Zapłać” i „Odrzuć płatność” | nikt, pieniądze nie są pobierane | tylko do prób na komputerze                                 |

Co jest gotowe od razu:

- **Przelew i BLIK na telefon** działają po wpisaniu danych w panelu (Ustawienia sklepu, zakładka
  Płatności). Numer rachunku jest sprawdzany sumą kontrolną. Nieopłacone zamówienie przelewem sklep
  sam anuluje po 7 dniach (liczbę dni zmienisz w `PRZELEW_DNI_NA_WPLATE`).
- **Stripe** jest w kodzie i włącza się, gdy w `.env` są oba klucze: `STRIPE_SECRET_KEY`
  i `STRIPE_WEBHOOK_SECRET`. Klient, który przerwał płatność, wraca do niej przyciskiem „Zapłać
  teraz”.

Co musisz zrobić sam:

- Założyć i aktywować konto w Stripe (dane osoby lub firmy, rachunek do wypłat), włączyć tam metody
  płatności i dodać punkt odbioru webhooka. Instrukcja krok po kroku, z listą 12 kroków:
  [docs/PLATNOSCI-KROK-PO-KROKU.md](docs/PLATNOSCI-KROK-PO-KROKU.md).
- Sprawdzić, na jakiej podstawie możesz sprzedawać i jakie masz obowiązki podatkowe. Szablon tego
  nie rozstrzyga.
- Przelewy24 albo PayU bez pośrednictwa Stripe są w kodzie tylko szkieletem dla programisty
  ([docs/DOSTAWCY-PLATNOSCI.md](docs/DOSTAWCY-PLATNOSCI.md)) i nie pojawiają się w sklepie.

> [!CAUTION]
> **Płatność testowa nie może być włączona na serwerze.** Flaga `PLATNOSCI_TESTOWE=1` włącza udawaną
> bramkę, którą da się „opłacić” bez pieniędzy. Działa tylko przy `corepack pnpm dev`. Sklep
> w trybie produkcyjnym z tą flagą w ogóle nie wystartuje i pokaże w logu, co usunąć. Kluczy płatności
> nie wklejaj do repozytorium ani na zrzuty ekranu: są tylko w `.env`.

## Wystawienie sklepu w internecie

Sklep dla klientów działa na serwerze, nie na Twoim komputerze. Potrzebny jest program, który działa
bez przerwy (zwykły hosting „na PHP” się nie nada), trwały dysk, co najmniej 20 GB miejsca, domena
i kilka GB pamięci na samo budowanie sklepu. Jak wybrać serwer: [docs/HOSTING.md](docs/HOSTING.md).

[docs/WDROZENIE.md](docs/WDROZENIE.md) prowadzi krok po kroku od pustego serwera VPS z Ubuntu LTS
albo Debianem do sklepu pod `https://twoj-sklep.pl`, który sam wstaje po restarcie serwera. Opisuje:

- instalację Node.js, budowanie (`corepack pnpm build`) i usługę systemd;
- Caddy z darmowym certyfikatem HTTPS (albo Nginx);
- pocztę, ustawienia bezpieczeństwa i sprawdzenie konfiguracji: `corepack pnpm sprawdz-wdrozenie`;
- **kopie zapasowe**: `corepack pnpm backup` robi archiwum z bazą, zdjęciami, modelami 3D i plikami
  z zapytań o druk; instrukcja pokazuje też codzienną kopię z crona i odtwarzanie;
- **Dockera** (`docker compose up -d --build`, sklep i Caddy w dwóch kontenerach). Ta droga nie była
  jeszcze sprawdzona na żywo, opis jest w części „Uruchomienie w Dockerze”.

## Aktualizacja szablonu

Nowa wersja szablonu to nowy kod i czasem zmiany w bazie. Zanim zaktualizujesz, przeczytaj
w [CHANGELOG.md](CHANGELOG.md) „Uwagi przy aktualizacji” wersji, na którą przechodzisz.

Na komputerze, przy zatrzymanym sklepie:

```powershell
corepack pnpm backup
git pull
corepack pnpm install
corepack pnpm aktualizuj
corepack pnpm dev
```

`corepack pnpm aktualizuj` robi kopię bazy przed zmianą i wprowadza zaległe zmiany. Bez niego sklep
nie wystartuje i napisze, co zrobić. Na serwerze dochodzi budowanie i restart usługi: pełna kolejność
oraz wersja dla osób, które pobierają ZIP, są w
[docs/WDROZENIE.md, „Aktualizacja sklepu”](docs/WDROZENIE.md#aktualizacja-sklepu).

Jeśli zmieniałeś pliki szablonu (np. stały tekst regulaminu), `git pull` może zgłosić konflikt.
Zapisz swoje zmiany gdzie indziej, przywróć plik i dopisz zmiany po aktualizacji.

## Dla programistów

**Stos:** Next.js 16, Payload CMS 3 z wtyczką ecommerce, SQLite (`@payloadcms/db-sqlite`),
TypeScript, pnpm przez corepack (`packageManager` w `package.json`), testy w Vitest i Playwright.

**Struktura:**

```text
src/app/(app)          witryna sklepu
src/panel              widoki i endpointy panelu
src/collections        model danych (kolekcje Payload)
src/globals            ustawienia sklepu
src/lib/zamowienie     zamówienie
src/platnosci          dostawcy płatności
src/lib/bezpieczenstwo limity, sekrety, reguły startu w produkcji
src/migrations         wersjonowane migracje bazy
narzedzia/             kreator, kopia zapasowa, sprawdzenie wdrożenia, bramki
docker/                pliki do Dockera (razem z Dockerfile i docker-compose.yml)
```

**Polecenia:**

| Polecenie                                          | Co robi                                                                 |
| -------------------------------------------------- | ----------------------------------------------------------------------- |
| `corepack pnpm dev`                                | sklep na porcie 3210, tylko `127.0.0.1` (inny port: `dev -p NUMER`)     |
| `corepack pnpm build`, `corepack pnpm start`       | budowanie i start produkcyjny                                           |
| `corepack pnpm typecheck`                          | sprawdzenie typów                                                       |
| `corepack pnpm test:int`                           | testy integracyjne                                                      |
| `corepack pnpm test:e2e`                           | testy przeglądarkowe                                                    |
| `corepack pnpm test:narzedzia`                     | testy narzędzi (kopia zapasowa i inne)                                  |
| `corepack pnpm bramki`                             | bramki jakości; piszą do bazy, więc nie na sklepie z prawdziwymi danymi |
| `corepack pnpm aktualizuj`                         | zaległe migracje bazy, z kopią przed zmianą                             |
| `corepack pnpm migracja:nowa <nazwa> --skip-empty` | nowa migracja po zmianie kolekcji                                       |

Znany problem: `corepack pnpm lint` z obecną konfiguracją ESLint kończy się błędem, więc bramka B1
(typy, lint, budowanie) wychodzi na czerwono przez sam lint. Typy i budowanie przechodzą.

Schemat bazy zmieniają tylko migracje (tryb „push” jest wyłączony także w `dev`). Sklep z zaległymi
migracjami nie startuje. Kreator ma tryb bez pytań: `KREATOR_BEZ_PYTAN=1`, `KREATOR_EMAIL`,
`KREATOR_HASLO`, `KREATOR_DANE_POKAZOWE=1|0`, `KREATOR_ADRES`.

Więcej: testy i bramki w [docs/TESTY.md](docs/TESTY.md), projekt warstwy zamówień i płatności
w [docs/PLATNOSCI.md](docs/PLATNOSCI.md), nowy dostawca płatności w
[docs/DOSTAWCY-PLATNOSCI.md](docs/DOSTAWCY-PLATNOSCI.md), nowa migracja w
[docs/WDROZENIE.md](docs/WDROZENIE.md#nowa-migracja-dla-dewelopera-szablonu).

## Dokumentacja

| Plik                                                               | O czym                                                                                                   |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| [docs/PIERWSZE-KROKI.md](docs/PIERWSZE-KROKI.md)                   | z pokazowego sklepu do własnego: kolory, produkty, dane sprzedawcy, dostawy, regulamin, próba zamówienia |
| [docs/OBSLUGA-SKLEPU.md](docs/OBSLUGA-SKLEPU.md)                   | praca na co dzień: zamówienia, wysyłki, filament, opinie, kody, druk z pliku, przerwa, kopia z panelu    |
| [docs/PLATNOSCI-KROK-PO-KROKU.md](docs/PLATNOSCI-KROK-PO-KROKU.md) | przelew, BLIK na telefon, Stripe w trybie testowym i prawdziwym                                          |
| [docs/HOSTING.md](docs/HOSTING.md)                                 | jak wybrać serwer i domenę                                                                               |
| [docs/WDROZENIE.md](docs/WDROZENIE.md)                             | sklep pod własną domeną (także Docker), poczta, bezpieczeństwo, kopie, aktualizacje                      |
| [CHANGELOG.md](CHANGELOG.md)                                       | co się zmieniło w nowej wersji i co zrobić przy aktualizacji                                             |
| [docs/TESTY.md](docs/TESTY.md)                                     | testy i bramki jakości (dla programistów)                                                                |
| [docs/BRAMKI.md](docs/BRAMKI.md)                                   | co sprawdza każda bramka jakości i jak ją uruchomić (dla programistów)                                   |
| [docs/KIERUNEK.md](docs/KIERUNEK.md)                               | zasady wyglądu: kolory, kroje pisma, czego unikać (dla programistów)                                     |
| [docs/PLATNOSCI.md](docs/PLATNOSCI.md)                             | projekt warstwy zamówień i płatności (dla programistów)                                                  |
| [docs/DOSTAWCY-PLATNOSCI.md](docs/DOSTAWCY-PLATNOSCI.md)           | jak dopisać dostawcę płatności (dla programistów)                                                        |
| [LICENCJE-OBCE.md](LICENCJE-OBCE.md)                               | kod z innych projektów (szablon Payload, dekodery modeli 3D) i jego licencje                             |

## Uwaga prawna

Teksty regulaminu, polityki prywatności, strony o zwrotach i formularza odstąpienia od umowy to
wzór, nie porada prawna. Pomagają nie zapomnieć o ważnych punktach, ale nie gwarantują zgodności
z prawem. Przed otwarciem sklepu sprawdź je sam albo z prawnikiem. To, czy możesz sprzedawać bez
firmy, jakie masz obowiązki podatkowe i co musi być w regulaminie, musisz ustalić samodzielnie.
Licznik limitu sprzedaży bez firmy w panelu to pomoc, nie porada podatkowa.

## Licencja

Copyright (C) 2026 PerunPL

GNU Affero General Public License w wersji 3 (AGPL-3.0), treść w pliku [LICENSE](LICENSE).

W skrócie:

- Możesz za darmo postawić na tym szablonie własny sklep i na nim zarabiać.
- Możesz zmieniać kod pod siebie.
- Jeśli przerobisz szablon i udostępnisz go dalej (także jako działający w sieci sklep albo usługę dla
  innych), musisz udostępnić kod źródłowy swoich zmian na tej samej licencji i zostawić informację
  o autorach. Nie wolno zamknąć przeróbki i wydać jej jako własnego, zamkniętego produktu.

Licencja dotyczy kodu szablonu. Biblioteki, z których korzysta (Payload, Next i inne), mają własne
licencje. Co w repozytorium pochodzi z innych projektów (szablon Payload na licencji MIT, dekodery
modeli 3D) i na jakich licencjach, opisuje [LICENCJE-OBCE.md](LICENCJE-OBCE.md). Teksty
regulaminu, polityki prywatności i strony o zwrotach to wzór, nie porada prawna.

## Pomoc i społeczność

- **Discord: [discord.gg/JHchFkst7j](https://discord.gg/JHchFkst7j)**: pomoc przy instalacji,
  pytania o szablon, pokazanie własnego sklepu.
- **Błędy i propozycje:** [Issues na GitHubie](https://github.com/her4citlus/szablon-3d-sklep/issues).
  Opisz, co robiłeś, co się stało i wklej komunikat błędu. Nie wklejaj pliku `.env`, kluczy ani
  haseł.
