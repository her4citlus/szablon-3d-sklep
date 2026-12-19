# Wdrożenie: sklep pod Twoją domeną

Ta instrukcja prowadzi od pustego serwera VPS z Ubuntu LTS albo Debianem do sklepu, który działa pod
adresem `https://twoj-sklep.pl`, sam wstaje po restarcie serwera i robi codzienne kopie. Jak wybrać
serwer: [HOSTING.md](HOSTING.md).

Sklep to jedna aplikacja Node.js (Next.js i Payload) z bazą SQLite w pliku `dane/sklep.db` i plikami
w `public/media` oraz `public/modele3d`. Działa na porcie 3210, a przed nim stoi Caddy: program,
który przyjmuje ruch z internetu, załatwia certyfikat HTTPS i przekazuje żądania do sklepu
(taki pośrednik to „reverse proxy”).

W przykładach zamień:

- `twoj-sklep.pl` na swoją domenę;
- `ADRES_IP` na adres IPv4 serwera (podaje go dostawca);
- `admin` na nazwę użytkownika, którym logujesz się na serwer (często `root` albo `ubuntu`).

Komendy w blokach `bash` wpisujesz na serwerze, w blokach `powershell` na swoim komputerze z Windowsem.
Okno PowerShella, w którym działa `ssh`, jest połączone z serwerem. Gdy instrukcja każe wpisać
komendę `powershell` na swoim komputerze (np. `scp`), **otwórz drugie okno PowerShella** i wpisz ją
tam, a pierwszego nie zamykaj. Każdą komendę wpisujesz osobno i zatwierdzasz Enterem. Komendy
z `sudo` mogą zapytać o hasło Twojego użytkownika na serwerze (przy wpisywaniu nie widać znaków).

Wolisz Dockera? Część „Uruchomienie w Dockerze” zastępuje kroki 4–14.

## 1. Połączenie z serwerem

Na swoim komputerze w PowerShellu:

```powershell
ssh admin@ADRES_IP
```

Przy pierwszym połączeniu pojawi się pytanie o „fingerprint”. Wpisz `yes`. Potem hasło albo
logowanie kluczem, zależnie od tego, jak skonfigurował to dostawca. Gdy zobaczysz znak zachęty
w rodzaju `admin@serwer:~$`, jesteś na serwerze.

Jeśli dostawca przysłał hasło e-mailem, od razu je zmień (wpisz obecne, potem dwa razy nowe, długie
i nieużywane nigdzie indziej):

```bash
passwd
```

**Połączenie się zerwało?** (okno nic nie przyjmuje albo pisze `Connection closed`, `broken pipe`).
To się zdarza po kilku minutach bezczynności. Zamknij okno, otwórz nowe, połącz się ponownie
(`ssh admin@ADRES_IP`) i przejdź do katalogu, w którym byłeś (np. `sudo -iu sklep`, potem
`cd /srv/sklep`). Komendę, która była w trakcie, powtórz od początku.

## 2. Domena: ustaw ją teraz

Zmiany w DNS (systemie, który zamienia nazwę domeny na adres serwera) potrzebują od kilku minut do
kilku godzin, zanim zadziałają wszędzie. Dlatego ustaw je na początku.

W panelu firmy, u której masz domenę, w ustawieniach DNS dodaj rekordy:

| Typ | Nazwa | Wartość |
|---|---|---|
| A | `@` (sama domena) | `ADRES_IP` |
| A | `www` | `ADRES_IP` |
| AAAA | `@` i `www` | adres IPv6 serwera, **tylko jeśli serwer go ma** |

Rekord AAAA z błędnym adresem przeszkodzi w wydaniu certyfikatu, więc bez pewności go nie dodawaj.

Sprawdzenie na swoim komputerze:

```powershell
Resolve-DnsName twoj-sklep.pl
```

Gdy w wyniku jest Twój `ADRES_IP` (wiersz typu `A`), DNS działa. Jeśli jest inny adres albo błąd,
odczekaj i sprawdź ponownie.

## 3. Aktualizacja systemu i zapora

```bash
sudo apt update
```

```bash
sudo apt upgrade -y
```

```bash
sudo apt install -y git unzip curl ufw
```

Zapora (ufw) blokuje wszystko poza tym, na co pozwolisz. Pozwól na SSH, **zanim** ją włączysz,
inaczej stracisz połączenie z serwerem:

```bash
sudo ufw allow 22/tcp
```

```bash
sudo ufw allow 80/tcp
```

```bash
sudo ufw allow 443/tcp
```

```bash
sudo ufw enable
```

Zatwierdź `y`. Sprawdzenie:

```bash
sudo ufw status
```

Mają być tylko porty 22, 80 i 443 z `ALLOW`. Portu sklepu (3210) nie otwierasz: z internetu sklep
jest dostępny tylko przez Caddy. Jeśli dostawca VPS ma też własną zaporę w panelu, otwórz w niej
te same trzy porty.

## 4. Node.js i corepack

Zainstaluj Node.js z repozytorium NodeSource (seria 24; seria 26 też jest obsługiwana):

```bash
curl -fsSL https://deb.nodesource.com/setup_24.x -o nodesource_setup.sh
```

```bash
sudo -E bash nodesource_setup.sh
```

```bash
sudo apt install -y nodejs
```

Sprawdzenie:

```bash
node --version
```

Wersja musi być 24.22.3 lub nowsza z serii 24 (albo 26.13.1 i nowsza). Potem:

```bash
corepack --version
```

Jeśli pojawi się `command not found`, doinstaluj corepack:

```bash
sudo npm install -g corepack
```

## 5. Użytkownik i katalog sklepu

Sklep nie powinien działać z uprawnieniami administratora (root). Utwórz dla niego zwykłego
użytkownika `sklep` bez hasła i katalog `/srv/sklep`:

```bash
sudo adduser --disabled-password --gecos "" sklep
```

```bash
sudo mkdir -p /srv/sklep
```

```bash
sudo chown sklep:sklep /srv/sklep
```

Dalej pracujesz na dwóch kontach. Na koncie `sklep` instalujesz i budujesz sklep. Przełączasz się
na nie komendą:

```bash
sudo -iu sklep
```

Znak zachęty zmieni się na `sklep@…`. Wracasz na swoje konto komendą `exit`. Komendy z `sudo`
(usługa, Caddy, zapora) wpisujesz na swoim koncie, bo `sklep` nie ma tych uprawnień.

## 6. Wgranie kodu

**Z gita** (na koncie `sklep`):

```bash
cd /srv/sklep
```

```bash
git clone https://github.com/her4citlus/szablon-3d-sklep.git .
```

Kropka na końcu oznacza „do bieżącego katalogu”.

**Z ZIP-a.** Użyj ZIP-a pobranego ze strony repozytorium, a nie spakowanego katalogu z własnego
komputera (tamten ma w środku `node_modules`, Twój `.env` i bazę z próbami). Na swoim komputerze:

```powershell
scp C:\Users\TWOJA_NAZWA\Downloads\szablon-3d-sklep-main.zip admin@ADRES_IP:/tmp/sklep.zip
```

Na serwerze, na swoim koncie:

```bash
sudo unzip /tmp/sklep.zip -d /tmp/sklep-kod
```

```bash
ls /tmp/sklep-kod
```

Zobaczysz jeden katalog (np. `szablon-3d-sklep-main`). Skopiuj jego zawartość, podając tę nazwę:

```bash
sudo cp -a /tmp/sklep-kod/szablon-3d-sklep-main/. /srv/sklep/
```

```bash
sudo chown -R sklep:sklep /srv/sklep
```

Sprawdzenie: `ls /srv/sklep` pokazuje m.in. `package.json`, `src`, `docs`.

## 7. Plik `.env` na serwerze

Na koncie `sklep`:

```bash
cd /srv/sklep
```

```bash
cp .env.example .env
```

```bash
chmod 600 .env
```

Ostatnia komenda sprawia, że plik może czytać tylko użytkownik `sklep`. Wygeneruj **nowy** sekret
(nie kopiuj tego z komputera):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Otwórz plik w edytorze nano:

```bash
nano .env
```

Ustaw:

| Zmienna | Wartość na serwerze |
|---|---|
| `PAYLOAD_SECRET` | wygenerowany ciąg (64 znaki) |
| `NEXT_PUBLIC_SERVER_URL` | `https://twoj-sklep.pl` (bez ukośnika na końcu, bez `www`, jeśli `www` ma przekierowywać) |
| `SITE_NAME` | nazwa sklepu do e-maili |
| `ZAUFANE_PROXY` | `1` (przed sklepem stoi Caddy). Obowiązkowe: bez tej linii sklep pod `https://` nie wystartuje |
| `SMTP_*` | dane poczty, opis w części „Poczta” |
| `SEED_ADMIN_*`, `ADMIN_*` | puste (konto utworzysz w kroku 10, hasło wpiszesz w terminalu) |
| `PLATNOSCI_TESTOWE` | puste |
| `STRIPE_*` | puste albo klucze ([PLATNOSCI-KROK-PO-KROKU.md](PLATNOSCI-KROK-PO-KROKU.md)) |

W nano poruszasz się strzałkami. Zapis: Ctrl+O, potem Enter. Wyjście: Ctrl+X.

`NEXT_PUBLIC_SERVER_URL` trafia też do zbudowanej wersji sklepu. Po każdej jego zmianie trzeba
ponownie zbudować sklep (krok 11).

## 8. Instalacja bibliotek

Na koncie `sklep`, w `/srv/sklep`:

```bash
corepack pnpm install --frozen-lockfile
```

Za pierwszym razem corepack zapyta o pobranie pnpm: wpisz `y` i Enter. Instalacja trwa kilka minut
i kończy się bez `ERR`. `--frozen-lockfile` instaluje dokładnie te wersje bibliotek, które są
zapisane w `pnpm-lock.yaml`.

## 9. Utworzenie bazy danych

Sklep **nie tworzy sam tabel w bazie**. Robi to osobna komenda. Uruchamiasz ją przed pierwszym
budowaniem i po każdej aktualizacji:

```bash
corepack pnpm aktualizuj
```

Komenda tworzy plik `dane/sklep.db` z tabelami. Danych nie dodaje i niczego nie pyta. Na końcu
pojawia się wiersz `Gotowe. Baza sklepu jest aktualna`. Bez tego kroku sklep nie wystartuje:
napisze `Sklep nie wystartuje. Nie ma jeszcze bazy sklepu…` i poda tę komendę. Zachowanie po
aktualizacjach opisuje rozdział „Aktualizacja sklepu”. (Dawna nazwa `baza:aktualizuj` nadal działa
i robi dokładnie to samo.)

## 10. Konto administratora

```bash
corepack pnpm admin:utworz
```

Komenda zapyta o adres e-mail i hasło (co najmniej 12 znaków, nie popularne, inne niż e-mail).
Wpisywanych znaków hasła nie widać, to normalne. Na końcu: `Utworzono konto administratora …`.

Danych pokazowych na serwerze nie wgrywaj. Produkty, ustawienia i dane do przelewu wpiszesz
w panelu po uruchomieniu ([PIERWSZE-KROKI.md](PIERWSZE-KROKI.md)). Wolisz przenieść sklep
przygotowany na komputerze? Zobacz część „Przeniesienie sklepu z komputera”.

## 11. Budowanie

```bash
corepack pnpm build
```

Trwa od kilku do kilkunastu minut i kończy się tabelą stron. Jeśli pojawi się `Killed` albo
`JavaScript heap out of memory`, serwerowi brakuje pamięci: dodaj swap ([HOSTING.md](HOSTING.md))
i zbuduj ponownie.

## 12. Sprawdzenie konfiguracji

```bash
corepack pnpm sprawdz-wdrozenie
```

Narzędzie czyta `.env` tak jak sklep i wypisuje listę „Do poprawy (blokuje)”, „Do sprawdzenia”
i „Dobrze”. Wartości sekretów nie są wypisywane. Wynik ma brzmieć `Wynik: bez błędów, …
ostrzeżeń do przejrzenia.` Jedno ostrzeżenie widzisz zawsze: o bazie SQLite w pliku i kopiach
zapasowych. To przypomnienie, nie błąd. Błędy z listy (sekret, adres sklepu, płatność testowa)
zatrzymałyby też start sklepu.

Wróć na swoje konto:

```bash
exit
```

## 13. Usługa systemd: sklep działa stale

systemd to część Linuksa, która uruchamia programy przy starcie serwera i podnosi je po awarii.
Utwórz plik usługi:

```bash
sudo nano /etc/systemd/system/sklep.service
```

Wklej:

```ini
[Unit]
Description=Sklep z wydrukami 3D
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=sklep
Group=sklep
WorkingDirectory=/srv/sklep
EnvironmentFile=/srv/sklep/.env
Environment=NODE_ENV=production
Environment=COREPACK_ENABLE_DOWNLOAD_PROMPT=0
ExecStart=/usr/bin/corepack pnpm start -H 127.0.0.1
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

`-H 127.0.0.1` sprawia, że sklep przyjmuje połączenia tylko z tego serwera (od Caddy), nawet gdyby
zapora była wyłączona. Jeśli `which corepack` pokazuje inną ścieżkę niż `/usr/bin/corepack`, wpisz ją
w `ExecStart`.

Zapisz (Ctrl+O, Enter, Ctrl+X) i uruchom:

```bash
sudo systemctl daemon-reload
```

```bash
sudo systemctl enable --now sklep
```

Sprawdzenie:

```bash
systemctl status sklep
```

Ma być `active (running)`. Wyjście z widoku: klawisz `q`. Potem:

```bash
curl -I http://127.0.0.1:3210
```

Ma się pojawić `HTTP/1.1 200 OK`. Jeśli status to `failed` albo `activating (auto-restart)`, przeczytaj
log (`journalctl -u sklep -n 50 --no-pager`). Komunikat „Sklep nie wystartuje — popraw konfigurację
w pliku .env” wymienia, co poprawić.

## 14. Caddy i HTTPS

Zainstaluj Caddy według instrukcji „Debian, Ubuntu, Raspbian” ze strony
[caddyserver.com/docs/install](https://caddyserver.com/docs/install). Wersja z oficjalnego
repozytorium Caddy jest nowsza niż ta z systemu; filtr logów niżej wymaga Caddy 2.7 lub nowszego.
Sprawdzenie: `caddy version`.

Otwórz plik konfiguracji:

```bash
sudo nano /etc/caddy/Caddyfile
```

Usuń jego zawartość i wklej:

```
twoj-sklep.pl {
    handle /api/platnosci/* {
        request_body {
            max_size 64KB
        }
        reverse_proxy 127.0.0.1:3210
    }
    handle /api/druk-z-pliku {
        request_body {
            max_size 21MiB
        }
        reverse_proxy 127.0.0.1:3210
    }
    handle {
        request_body {
            max_size 40MB
        }
        reverse_proxy 127.0.0.1:3210
    }
    log {
        output file /var/log/caddy/sklep.log
        format filter {
            request>uri regexp "^(/(?:reset-hasla|admin/reset)/)[^?]*|[?].*$" "${1}[ukryte]"
        }
    }
}

www.twoj-sklep.pl {
    redir https://twoj-sklep.pl{uri} permanent
}
```

Co tu jest:

- Caddy sam pobiera i odnawia certyfikat Let's Encrypt dla obu nazw i przekierowuje `http://` na
  `https://`;
- `www.twoj-sklep.pl` przekierowuje na adres bez `www`. Sklep przyjmuje logowanie tylko z adresu
  z `NEXT_PUBLIC_SERVER_URL`, więc klienci powinni trafiać na jeden adres;
- limity wielkości żądań i filtr logów opisuje część „Bezpieczeństwo”.

Zapisz i przeładuj:

```bash
sudo systemctl reload caddy
```

Po chwili otwórz `https://twoj-sklep.pl`. Jeśli przeglądarka zgłasza błąd certyfikatu, sprawdź
`journalctl -u caddy -n 50 --no-pager`: najczęściej DNS jeszcze nie wskazuje serwera (krok 2)
albo porty 80 i 443 są zamknięte (krok 3).

Sprawdź też, że port sklepu jest zamknięty z zewnątrz. Na swoim komputerze:

```powershell
Test-NetConnection twoj-sklep.pl -Port 3210
```

Ma być `TcpTestSucceeded : False`.

### Wariant: Nginx

Jeśli na serwerze działa już Nginx, możesz użyć go zamiast Caddy (certyfikat np. przez
`certbot --nginx`). `ZAUFANE_PROXY=1` obowiązuje tak samo.

```nginx
server {
    listen 443 ssl http2;
    server_name twoj-sklep.pl;
    # ssl_certificate / ssl_certificate_key — dopisze certbot

    client_max_body_size 40m;   # co najmniej 31 MB: model 3D do 30 MB i dane formularza

    location = /api/druk-z-pliku {
        client_max_body_size 21m;   # plik klienta do 20 MB i pola formularza
        proxy_pass http://127.0.0.1:3210;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /api/platnosci/ {
        client_max_body_size 64k;   # webhooki płatności
        proxy_pass http://127.0.0.1:3210;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        proxy_pass http://127.0.0.1:3210;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
server {
    listen 80;
    server_name twoj-sklep.pl;
    return 301 https://$host$request_uri;
}
```

Logi bez tokenów dla Nginx: część „Bezpieczeństwo”.

## 15. Pierwsze logowanie

1. Otwórz `https://twoj-sklep.pl/admin` i zaloguj się kontem z kroku 10.
2. Na pulpicie przejrzyj listę „Zanim wpuścisz klientów”.
3. Uzupełnij sklep według [PIERWSZE-KROKI.md](PIERWSZE-KROKI.md) i zrób krótką próbę generalną
   (tamże, punkt 9). Dopóki nie wpiszesz danych do przelewu (Ustawienia sklepu, zakładka Płatności)
   albo nie włączysz Stripe, sklep pokazuje klientom „Sklep chwilowo nie przyjmuje zamówień”.

## Uruchomienie w Dockerze

**Ta droga nie była jeszcze sprawdzona na żywo** (część „Czego nikt nie sprawdził na żywo” na końcu).
Jeśli znasz Dockera, zastępuje kroki 4–14: zamiast Node.js, usługi systemd i Caddy z systemu
uruchamiasz dwa kontenery z `docker-compose.yml`: sklep i Caddy (HTTPS). Potrzebujesz Dockera
z poleceniem `docker compose` (instrukcja instalacji na stronie docs.docker.com, „Install Docker
Engine” dla Ubuntu lub Debiana) i kroków 1–3 i 6 z tej instrukcji (porty 22, 80, 443).

1. W katalogu z kodem utwórz `.env` z `.env.example` (`cp .env.example .env`, `chmod 600 .env`)
   i ustaw w nim: `PAYLOAD_SECRET` (nowy, jak w kroku 7), `SITE_NAME`, `SMTP_*` oraz dopisz
   `DOMENA=twoj-sklep.pl` (bez `https://` i bez `www`). `NEXT_PUBLIC_SERVER_URL`, `ZAUFANE_PROXY`
   i `DATABASE_URL` ustawia `docker-compose.yml` sam (`https://DOMENA`, `1`, baza w wolumenie).
   Jeśli jakieś hasło w `.env` ma znak `$`, wpisz `$$`.
2. Zbuduj i uruchom:

   ```bash
   docker compose up -d --build
   ```

   Pierwszy start trwa kilka minut: kontener tworzy bazę (`aktualizuj`) i buduje sklep. Sklep
   buduje się w kontenerze, a nie w obrazie, bo strona główna, regulamin i kontakt są przy budowaniu
   wypełniane danymi z bazy, a baza leży w wolumenie. Budowanie powtarza się po nowym obrazie i po
   zmianie `DOMENA`; sam restart kontenera go nie powtarza. Postęp: `docker compose logs -f sklep`
   (wyjście: Ctrl+C). Gotowe, gdy `docker compose ps` pokazuje przy sklepie `healthy`.
3. Konto administratora:

   ```bash
   docker compose exec sklep corepack pnpm admin:utworz
   ```

4. Otwórz `https://twoj-sklep.pl/admin` i dalej jak w kroku 15.

Dane są w wolumenach Dockera: `baza` (plik bazy), `media` i `modele3d` (wgrane pliki),
`zapytania_o_druk` (pliki klientów z formularza „Druk z Twojego pliku”), `kopie` (kopie zapasowe),
`caddy_dane` (certyfikaty). `docker compose down` ich nie usuwa; **nigdy nie
dodawaj `-v`** (`down -v` kasuje wolumeny razem z bazą). Portu sklepu 3210 compose nie wystawia na
zewnątrz: ruch idzie tylko przez Caddy z limitami żądań i filtrem logów jak w kroku 14.

| Zadanie | Komenda |
|---|---|
| kopia zapasowa | `docker compose exec sklep corepack pnpm backup` |
| pobranie kopii z kontenera na serwer | `docker compose cp sklep:/app/kopie ./kopie-z-kontenera` |
| sprawdzenie konfiguracji | `docker compose exec sklep corepack pnpm sprawdz-wdrozenie` |
| log sklepu | `docker compose logs --tail 100 sklep` |
| aktualizacja (po nowym kodzie, najpierw kopia) | `docker compose up -d --build` (schemat bazy i budowanie zrobią się przy starcie) |

Jeśli kontener sklepu kończy pracę zaraz po starcie, przeczytaj log: komunikat „Sklep nie
wystartuje — popraw konfigurację w pliku .env” wymienia, co poprawić. Budowanie w kontenerze
potrzebuje tyle pamięci co zwykłe budowanie ([HOSTING.md](HOSTING.md)).

## Poczta

Sklep wysyła e-maile:

- do klienta: potwierdzenie zamówienia (przy przelewie z danymi do przelewu i linkiem do stanu
  zamówienia), przyjęcie płatności, wysyłkę z numerem przesyłki, anulowanie (także automatyczne,
  po terminie na przelew), link do ustawienia nowego hasła;
- do właściciela konta: ostrzeżenie o serii nieudanych prób logowania (najwyżej raz na dobę);
- do Ciebie, na „E-mail kontaktowy” z Ustawień sklepu (zakładka Sklep): każde nowe zamówienie
  (temat „Nowe zamówienie <numer>: <kwota>”, w treści sposób płatności, pozycje i link do zamówienia
  w panelu), nowe zapytanie o druk z pliku oraz alarmy płatności: wpłatę za zamówienie, które było
  już anulowane, niezgodną kwotę i odrzucany webhook
  ([OBSLUGA-SKLEPU.md](OBSLUGA-SKLEPU.md#alarmy-e-mail));
- do klienta przy druku z pliku: potwierdzenie zapytania i wycenę (po kliknięciu „Wyślij wycenę”).

Bez pola „E-mail kontaktowy” powiadomienie o nowym zamówieniu nie ma dokąd pójść: w logu sklepu
zostaje błąd z numerem zamówienia. Zamówienie i tak się zapisuje i widzisz je na pulpicie panelu.

Bez `SMTP_HOST` e-maile nie wychodzą: w logu serwera zostaje tylko adresat i temat.

### Konfiguracja

Potrzebujesz konta pocztowego, które pozwala wysyłać przez SMTP (protokół wysyłki poczty). Dwie
typowe drogi:

**Skrzynka w Twojej domenie** (u firmy hostingowej albo dostawcy poczty). Dane serwera SMTP znajdziesz
w panelu tej firmy, zwykle w opisie konfiguracji programu pocztowego.

```
SMTP_HOST=serwer SMTP z panelu dostawcy, np. mail.twoj-sklep.pl
SMTP_PORT=465
SMTP_SECURE=
SMTP_USER=sklep@twoj-sklep.pl
SMTP_PASS=hasło tej skrzynki
SMTP_FROM=sklep@twoj-sklep.pl
```

**Usługa do wysyłki e-maili z aplikacji** (np. Brevo, Mailgun, Amazon SES; to przykłady, nie jedyne
możliwości). W panelu usługi dodajesz swoją domenę, potwierdzasz ją rekordami DNS i dostajesz dane
SMTP:

```
SMTP_HOST=adres SMTP z panelu usługi
SMTP_PORT=587
SMTP_SECURE=
SMTP_USER=login SMTP z panelu usługi
SMTP_PASS=klucz lub hasło SMTP z panelu usługi
SMTP_FROM=sklep@twoj-sklep.pl
```

Porty i `SMTP_SECURE` (tak działa kod sklepu):

| Port | `SMTP_SECURE` | Co się dzieje |
|---|---|---|
| 465 | puste albo `1` | połączenie szyfrowane od początku |
| 587 | puste | połączenie zwykłe, potem szyfrowanie (STARTTLS), jeśli serwer je oferuje |
| inny | `1` | szyfrowanie od początku na podanym porcie |

`SMTP_SECURE` rozumie tylko wartość `1`; `true` albo `tak` nic nie zmieniają. Port 25 wielu
dostawców VPS blokuje, więc używaj 465 albo 587.

`SMTP_FROM` to adres nadawcy. Musi należeć do domeny, z której pozwala wysyłać Twój serwer SMTP.
Bez `SMTP_FROM` nadawcą jest `sklep@localhost`, a takie wiadomości wiele skrzynek odrzuca.

**SPF i DKIM.** To rekordy w DNS Twojej domeny, które mówią skrzynkom odbiorców, że dany serwer
może wysyłać pocztę w Twoim imieniu (SPF), i dodają do wiadomości podpis, który da się sprawdzić
(DKIM). Bez nich e-maile ze sklepu często trafiają do spamu albo są odrzucane. Dokładną treść
rekordów podaje Twój dostawca poczty albo usługa wysyłkowa; dodajesz je tam, gdzie rekordy A
z kroku 2. Warto dodać też rekord DMARC, jeśli dostawca go opisuje.

Po zmianie `.env` zrestartuj sklep:

```bash
sudo systemctl restart sklep
```

### Test poczty

1. Otwórz `https://twoj-sklep.pl/zapomnialem-hasla` i wpisz adres swojego konta administratora.
2. Po chwili powinien przyjść e-mail „Ustaw nowe hasło — …” z linkiem ważnym godzinę. Hasła nie
   musisz zmieniać.
3. Brak e-maila: sprawdź spam, potem log sklepu (`journalctl -u sklep -n 100 --no-pager`). Wpis
   „E-mail nie został wysłany (brak SMTP_HOST w .env)” oznacza brak konfiguracji, a „Nie udało się
   wysłać e-maila” błąd serwera SMTP (zły port, login, hasło, nadawca spoza domeny).

Próśb o reset z jednego adresu może być najwyżej 5 na godzinę.

Powiadomienie o nowym zamówieniu sprawdzisz przy krótkiej próbie po wdrożeniu
([PIERWSZE-KROKI.md](PIERWSZE-KROKI.md), punkt 9): po złożeniu zamówienia na „E-mail kontaktowy”
ma przyjść „Nowe zamówienie …”.

## Bezpieczeństwo

### Sekrety

- `PAYLOAD_SECRET`: co najmniej 32 losowe znaki. Zmiana wyloguje wszystkich.
- `.env` nie trafia do repozytorium ani do kopii wysyłanych komukolwiek. Na serwerze ma prawa `600`.

### `ZAUFANE_PROXY`: skąd sklep bierze adres klienta

Od adresu klienta zależą limity prób: logowanie, rejestracja, reset hasła, zamówienia, koszyk.
**Za reverse proxy (Caddy, Nginx) `ZAUFANE_PROXY` musi być ustawione.** Bez tego sklep widzi
wszystkich klientów pod jednym adresem: proxy. Wtedy 10 błędnych logowań w ciągu 15 minut, od
kogokolwiek, blokuje logowanie wszystkim, także Tobie w panelu.

**W produkcji pod publicznym adresem `https://` sklep bez linii `ZAUFANE_PROXY` w `.env` nie
wystartuje.** W logu (`journalctl -u sklep`) zobaczysz „Sklep nie wystartuje — popraw konfigurację
w pliku .env” i zdanie o `ZAUFANE_PROXY`. Wpisz `ZAUFANE_PROXY=1` (Caddy, Nginx) albo świadomie
`ZAUFANE_PROXY=0` (sklep sam przyjmuje połączenia) i uruchom sklep ponownie. Na komputerze
(`corepack pnpm dev`) i w próbie produkcji z adresem `localhost` ta zasada nie obowiązuje.

| Jak stoi sklep | `ZAUFANE_PROXY` |
|---|---|
| Klienci łączą się wprost ze sklepem (bez proxy) | `0` (domyślnie): nagłówek `X-Forwarded-For` jest ignorowany |
| Jedno proxy: Caddy, Nginx, Nginx Proxy Manager | `1` |
| Dwa pośredniki, np. Cloudflare i Nginx | `2` |

Za duża wartość pozwala klientowi podać fałszywy adres i obejść limity. `corepack pnpm
sprawdz-wdrozenie` pokazuje błąd, gdy sklep działa pod `https://`, a `ZAUFANE_PROXY` nie ma w `.env`,
i ostrzega (razem z listą na pulpicie panelu), gdy jest ustawione na `0`. Do tego, gdy żądanie dochodzi przez proxy (ma nagłówek `X-Forwarded-For`),
a `ZAUFANE_PROXY` jest puste albo `0`, panel pokazuje zalogowanemu administratorowi na każdym
ekranie pasek „Sklep działa za proxy, a w pliku .env nie ustawiono ZAUFANE_PROXY…”. Pasek znika po
ustawieniu `ZAUFANE_PROXY=1` i restarcie sklepu.

Adresy IPv6 limity liczą dla całej sieci `/64` (jedno łącze dostaje zwykle całą taką pulę adresów),
a nie dla pojedynczego adresu.

Konto nie blokuje się po złych hasłach (żeby obcy nie mógł odciąć Cię od panelu). Zamiast tego
działają: limit prób z jednego adresu, spowalnianie przy serii prób na jedno konto i e-mail do
właściciela konta (najwyżej raz na dobę). Dlatego hasło administratora powinno być długie
i nieużywane nigdzie indziej.

### Hasła administratorów

Hasło administratora: **co najmniej 12 znaków**, nie z listy popularnych, inne niż e-mail.
Tyle wymagają kreator i `corepack pnpm admin:utworz`. Przy zmianie hasła w panelu też wybieraj
co najmniej 12 znaków (panel technicznie przyjmie 10, tak jak dla kont klientów;
polityka: `src/lib/bezpieczenstwo/hasla.ts`). Dopóki konto
ma hasło z `SEED_ADMIN_PASSWORD` albo `ADMIN_HASLO` w `.env`, pulpit i `sprawdz-wdrozenie`
pokazują ostrzeżenie. Konta administratora nie da się założyć w przeglądarce, tylko komendą na
serwerze.

### Wielkość żądań

Webhooki płatności (`/api/platnosci/…`) przyjmują dane od każdego z internetu, więc Caddy i Nginx
z tej instrukcji tną ich ciało do 64 KB (zdarzenia operatorów mają kilka KB). Formularz „Druk
z Twojego pliku” (`/api/druk-z-pliku`, też od każdego z internetu) dostaje **21 MiB**: plik klienta
do 20 MiB i pola formularza. W Caddy wpisz `21MiB`, nie `21MB` (Caddy liczy `MB` jako 1 000 000
bajtów, a to o włos za mało); w Nginx `21m` oznacza to samo co `21MiB`. Przy niższym limicie
klient z dużym plikiem dostanie błąd 413 od proxy zamiast komunikatu sklepu. Reszta: 40 MB.
Proxy musi przepuszczać **co najmniej 31 MB**, bo tyle może mieć żądanie z modelem 3D (plik do
30 MB plus dane formularza). Przy niższym limicie (np. domyślne 1 MB w Nginx, gdy zabraknie
`client_max_body_size`) wgranie modelu albo dużego zdjęcia kończy się błędem 413 z proxy. Gdyby
operator płatności zgłaszał błąd 413, podnieś limit w proxy, nie wyłączaj go.

Niezależnie od proxy sam sklep (`src/proxy.ts`, progi w `src/lib/bezpieczenstwo/limitCiala.ts`)
odrzuca kodem 413 za duże żądania do `/api/*`, zanim Payload zacznie je czytać:

- 64 KB: domyślnie, dla każdego żądania bez ważnej sesji (witryna wysyła małe dane);
- 1 MB: webhooki płatności;
- 20 MiB i 64 KiB: formularz „Druk z Twojego pliku” (`/api/druk-z-pliku`). Ten limit, liczbę zapytań
  i czas wysyłania pliku sprawdza sam formularz (`src/lib/drukZPliku/endpoint.ts`);
- 2 MB: żądania z ważną sesją. Zapis produktu z długim opisem albo ustawień sklepu bywa większy niż
  64 KB. Gdyby zapis w panelu kończył się błędem 413, skróć opis albo (programista) podnieś
  `MAKS_CIALO_SESJI`;
- przesyłanie plików (`/api/media` i `/api/modele3d`): pliki może przesyłać tylko zalogowany
  administrator. Każde inne żądanie z plikiem (multipart) dostaje 401 (brak logowania) albo 403
  (konto bez uprawnień administratora), zanim sklep przeczyta jego treść
  (`src/lib/bezpieczenstwo/przesylanie.ts`). Dla administratora obowiązują limity z
  `src/payload.config.ts` i `src/lib/bezpieczenstwo/pliki.ts`: jeden plik w żądaniu, plik do 30 MB
  (zdjęcie do 8 MB), całe żądanie do 31 MB. Jeśli kolejne porcje pliku przestaną dochodzić na
  dłużej niż 20 sekund (np. zerwane łącze), sklep przerywa wgrywanie; wtedy wgraj plik jeszcze raz.

Żądanie z ciałem bez nagłówka `Content-Length` (przesył porcjami) dostaje 411.

### Logi dostępu bez tokenów

Odnośnik do zamówienia z e-maila ma token dostępu w adresie (`/zamowienie/118?token=…`), a link
resetu hasła w ścieżce (`/reset-hasla/<token>`, `/admin/reset/<token>`). Kto czyta logi reverse
proxy, mógłby z nich otworzyć cudze zamówienie (z adresem i telefonem klienta) albo ustawić hasło,
dopóki link jest ważny. Dlatego logi zapisują adresy bez części po `?` i z ukrytym tokenem resetu.

**Caddy** (2.7+): blok `log` z Caddyfile w kroku 14. Jeden filtr na pole `request>uri` zamienia
zapytanie (`?…`) i token resetu na `[ukryte]`; ciasteczka i nagłówek `Authorization` Caddy
domyślnie sam pomija.

**Nginx**: `log_format` z `$uri` (ścieżka bez zapytania) zamiast `$request`; `map` i `log_format`
w bloku `http`, `access_log` w bloku `server`:

```nginx
map $uri $uri_do_logu {
    ~^/reset-hasla/   /reset-hasla/[ukryte];
    ~^/admin/reset/   /admin/reset/[ukryte];
    default           $uri;
}
log_format bez_tokenow '$remote_addr - [$time_local] "$request_method $uri_do_logu $server_protocol" '
                       '$status $body_bytes_sent "$http_user_agent"';

# w server { ... }
access_log /var/log/nginx/sklep.access.log bez_tokenow;
```

Sprawdź po zmianie: otwórz link zamówienia i zajrzyj do logu. Nie może być w nim `token=`.

### Nagłówki bezpieczeństwa (CSP)

Polityka CSP jest w `next.config.ts` (każdy wyjątek ma tam opis). Świadomy kompromis:
`script-src 'unsafe-inline'`. Next (App Router) wstawia w stronę skrypty inline z danymi do hydratacji;
dopuszczenie ich bez `'unsafe-inline'` wymaga nonce, czyli losowej wartości generowanej na każde
żądanie w proxy. Z nonce Next musi renderować dynamicznie **każdą** stronę (koniec stron statycznych
i pamięci podręcznej witryny). Dla małego sklepu to wolniejsze strony i większe obciążenie serwera.

Ryzyko: jeśli gdzieś w witrynie lub panelu znajdzie się błąd XSS (wstawienie cudzego HTML), CSP go nie
zatrzyma: wstrzyknięty skrypt inline się wykona. Pozostałe dyrektywy nadal ograniczają szkody:
skrypty tylko z własnej domeny (bez obcych CDN poza edytorem kodu w panelu), `connect-src 'self'`
utrudnia wysłanie danych na zewnątrz, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`,
`frame-ancestors 'self'`, a ciasteczko sesji jest `HttpOnly` (skrypt go nie odczyta). Dlatego treści od
klientów i z panelu zawsze trafiają na stronę jako tekst, nie surowy HTML.

## Kopie zapasowe

```bash
corepack pnpm backup
```

Komenda (na koncie `sklep`, w `/srv/sklep`) tworzy `kopie/kopia-RRRR-MM-DD_GGMMSS.tar.gz`: spójny
obraz bazy (SQLite `VACUUM INTO`, bezpieczne także przy działającym sklepie), pliki z `public/media`
i `public/modele3d` oraz pliki klientów z formularza „Druk z Twojego pliku” z
`dane/zapytania-o-druk`. Na końcu wypisuje `Kopia gotowa: …` z rozmiarem i liczbą plików. Kopie
zawierają dane klientów, ich pliki i skróty haseł: przechowuj je jak dane osobowe. Nie kopiuj pliku
`dane/sklep.db` zwykłym `cp` podczas pracy sklepu, używaj `backup`.

Baza działa w trybie WAL (dziennik zapisów z wyprzedzeniem): obok `dane/sklep.db` leżą pliki
`sklep.db-wal` i `sklep.db-shm`. Ostatnie zapisy bywają tylko w `-wal`, dopóki SQLite nie przepisze
ich do głównego pliku. Dlatego sam `sklep.db` skopiowany ręcznie może nie mieć ostatnich zamówień,
a usunięcie `-wal` przy zatrzymanym awaryjnie sklepie traci dane. `backup` i kopia z panelu czytają
bazę razem z dziennikiem i zapisują jeden zwykły plik bazy, bez `-wal` i `-shm`. Odczyt bazy
z kopii nie blokuje sklepu, a sklep czeka do 5 sekund na zajętą bazę, zamiast od razu zwracać błąd.

Przycisk „Pobierz kopię zapasową” na pulpicie panelu daje tylko plik bazy, bez zdjęć, modeli
i plików klientów ([OBSLUGA-SKLEPU.md](OBSLUGA-SKLEPU.md#kopia-zapasowa-z-panelu)). Pełną kopię
robi wyłącznie `backup`.

Katalog `dane/zapytania-o-druk` ma te same prawa co reszta katalogu sklepu (konto `sklep`). Nie
udostępniaj go przez serwer WWW: sklep wydaje te pliki tylko zalogowanemu administratorowi.

### Codziennie, automatycznie

Uruchom `corepack pnpm backup` raz ręcznie (tworzy katalog `kopie/`). Potem na koncie `sklep`
otwórz harmonogram zadań (cron):

```bash
crontab -e
```

Przy pierwszym razie wybierz edytor `nano`. Dopisz na końcu trzy linie:

```
COREPACK_ENABLE_DOWNLOAD_PROMPT=0
30 3 * * * cd /srv/sklep && /usr/bin/corepack pnpm backup >> /home/sklep/kopia-zapasowa.log 2>&1
45 3 * * * find /srv/sklep/kopie -name 'kopia-*.tar.gz' -mtime +14 -delete
```

Kopia powstaje codziennie o 3:30 czasu serwera, a kopie starsze niż 14 dni są usuwane. Sprawdź
następnego dnia: `ls -lh /srv/sklep/kopie` i `tail /home/sklep/kopia-zapasowa.log`.

### Poza serwer

Kopia na tym samym serwerze nie pomoże, gdy serwer padnie. Przynajmniej raz w tygodniu pobierz
najnowszą kopię na swój komputer (albo na dysk w chmurze). Katalog `kopie/` czyta tylko użytkownik
`sklep`, więc najpierw skopiuj plik do siebie. Na serwerze, na swoim koncie:

```bash
sudo cp /srv/sklep/kopie/kopia-2026-12-12_033000.tar.gz ~/
```

```bash
sudo chown $USER ~/kopia-2026-12-12_033000.tar.gz
```

Na swoim komputerze:

```powershell
scp admin@ADRES_IP:~/kopia-2026-12-12_033000.tar.gz C:\kopie-sklepu\
```

Potem usuń plik z katalogu domowego na serwerze (`rm ~/kopia-*.tar.gz`). Archiwum to zwykły
`.tar.gz`: otworzysz je 7-Zipem.

### Odtwarzanie

Zatrzymaj sklep (na swoim koncie):

```bash
sudo systemctl stop sklep
```

Na koncie `sklep`, w `/srv/sklep`:

```bash
corepack pnpm backup -- --odtworz kopie/kopia-2026-12-12_033000.tar.gz
```

Narzędzie sprawdza spójność bazy z archiwum. Obecna baza zostaje zachowana jako
`dane/sklep.db.przed-odtworzeniem-<data>` (razem z jej plikami `-wal` i `-shm`, jeśli były), a pliki z archiwum (zdjęcia, modele 3D, pliki z zapytań
o druk) nadpisują pliki o tych samych nazwach (innych nie usuwa). Kopie zrobione przed dodaniem
druku z pliku nie mają plików klientów: zapytania odtworzone z takiej kopii pokażą przycisk
pobrania, ale pliku nie będzie. Na końcu: `Odtworzono bazę …`. Uruchom sklep (`sudo systemctl start sklep`)
i sprawdź panel. Gdy wszystko działa, plik `.przed-odtworzeniem-…` możesz usunąć.

Na nowym serwerze: przejdź kroki 1–8, wgraj archiwum do `/srv/sklep/kopie/`, odtwórz je, potem
`corepack pnpm aktualizuj`, `corepack pnpm build` i kroki 12–15. Kopia ze starszej wersji sklepu
też się nada: `aktualizuj` doprowadzi ją do obecnej wersji (rozdział „Aktualizacja sklepu”).

## Przeniesienie sklepu z komputera

Jeśli produkty i ustawienia przygotowałeś na komputerze, możesz przenieść je kopią zapasową zamiast
wpisywać od nowa. Pamiętaj: przeniesiesz też zamówienia próbne (nie da się ich usunąć) i konta
z komputera. Wersja kodu na serwerze musi być ta sama co na komputerze.

1. Na komputerze, przy zatrzymanym `dev`, w katalogu sklepu: `corepack pnpm backup`. Kopia pojawi
   się w `kopie\`.
2. Wyślij ją na serwer:

   ```powershell
   scp C:\sklep\kopie\kopia-2026-12-12_120000.tar.gz admin@ADRES_IP:/tmp/
   ```

3. Na serwerze, po krokach 1–8, przenieś plik do katalogu sklepu:

   ```bash
   sudo install -o sklep -g sklep -D /tmp/kopia-2026-12-12_120000.tar.gz /srv/sklep/kopie/kopia-2026-12-12_120000.tar.gz
   ```

4. Na koncie `sklep` odtwórz kopię (część „Odtwarzanie”) zamiast kroków 9–10, potem
   `corepack pnpm aktualizuj` i dalej od kroku 11.

## Aktualizacja sklepu

Nowa wersja szablonu to nowy kod i czasem zmiany w bazie (nowe pola, nowe tabele). Zmiany w bazie
wykonuje jedna komenda: `corepack pnpm aktualizuj`. Zawsze w tej kolejności: kopia, nowy kod,
biblioteki, aktualizacja bazy, budowanie, start. Przeczytaj najpierw opis nowej wersji
w `CHANGELOG.md` („Uwagi przy aktualizacji”), zwłaszcza uwagi o usuwanych danych.

Gdy zapomnisz o aktualizacji bazy, sklep sam się nie uruchomi i napisze, co zrobić:
`Sklep nie wystartuje. Baza sklepu wymaga aktualizacji (zaległe zmiany: …)`. Nie przyjmie wtedy
żadnego zamówienia na niepasującej bazie. Wystarczy zatrzymać sklep, wykonać
`corepack pnpm aktualizuj` i uruchomić go ponownie.

### Gdy używasz gita

Na swoim koncie zatrzymaj sklep:

```bash
sudo systemctl stop sklep
```

Na koncie `sklep`, w `/srv/sklep`, po kolei:

```bash
corepack pnpm backup
```

```bash
git pull
```

```bash
corepack pnpm install --frozen-lockfile
```

```bash
corepack pnpm aktualizuj
```

```bash
corepack pnpm build
```

```bash
corepack pnpm sprawdz-wdrozenie
```

Na swoim koncie:

```bash
sudo systemctl start sklep
```

Jeśli `git pull` zgłasza konflikt, to zmieniałeś pliki szablonu (np. regulamin). Zapisz swoje zmiany
gdzie indziej, przywróć plik (`git checkout -- ŚCIEŻKA`) i dopisz zmiany ponownie po aktualizacji.

### Gdy pobierasz ZIP

Nowa wersja trafia do osobnego katalogu, a dane przenosisz kopią. Stara wersja zostaje na wypadek
problemów.

1. Wgraj i rozpakuj nowy ZIP jak w kroku 6, ale do `/srv/sklep-nowy` (utwórz go i nadaj właściciela
   `sklep` jak `/srv/sklep` w kroku 5).
2. Skopiuj `.env` (na swoim koncie):

   ```bash
   sudo cp -a /srv/sklep/.env /srv/sklep-nowy/.env
   ```

3. Zatrzymaj sklep: `sudo systemctl stop sklep`.
4. Na koncie `sklep`: w `/srv/sklep` zrób kopię (`corepack pnpm backup`) i zapamiętaj nazwę pliku.
5. Na koncie `sklep`, w `/srv/sklep-nowy`:

   ```bash
   corepack pnpm install --frozen-lockfile
   ```

   ```bash
   corepack pnpm backup -- --odtworz /srv/sklep/kopie/kopia-2026-12-12_210000.tar.gz
   ```

   ```bash
   cp -a /srv/sklep/kopie /srv/sklep-nowy/
   ```

   ```bash
   corepack pnpm aktualizuj
   ```

   ```bash
   corepack pnpm build
   ```

6. Zamień katalogi i uruchom sklep (na swoim koncie):

   ```bash
   sudo mv /srv/sklep /srv/sklep-stary
   ```

   ```bash
   sudo mv /srv/sklep-nowy /srv/sklep
   ```

   ```bash
   sudo systemctl start sklep
   ```

Powrót do starej wersji: zatrzymaj sklep, zamień katalogi z powrotem, uruchom. Gdy nowa wersja
działa kilka dni bez problemów, usuń `/srv/sklep-stary`.

Własne zmiany w plikach (np. uzupełniony regulamin) przenieś ręcznie do nowego katalogu przed
budowaniem.

### Co robi `aktualizuj`

Komenda niczego nie pyta i można ją uruchamiać dowolnie wiele razy. Po kolei:

1. Przed pierwszą zmianą zapisuje kopię całej bazy obok niej:
   `dane/sklep-przed-aktualizacja-<data>.db` (bez zdjęć; pełna kopia to nadal `backup`). Gdy sklep
   działa kilka dni bez problemów, starsze takie pliki możesz usunąć.
2. Wprowadza w bazie zmiany nowej wersji, jedną po drugiej. Każda wersja szablonu zapisuje w bazie,
   które zmiany już ma, więc nic nie wykona się dwa razy, nawet gdy przeskoczysz kilka wersji naraz.
3. Na końcu sprawdza, czy baza pasuje do kodu sklepu, i pisze
   `Gotowe. Baza sklepu jest aktualna (wykonane zmiany: …).`

Uruchomiona drugi raz pisze `Baza sklepu jest aktualna. Nic nie zmieniono.` i niczego nie rusza.
Podgląd bez żadnych zmian: `corepack pnpm aktualizuj sprawdz`. Gdy baza nie jest plikiem (zmienna
`DATABASE_URL` wskazuje `libsql://…`), komenda nie umie zrobić kopii i bez słowa `bez-kopii`
niczego nie zmieni: najpierw zrób kopię u dostawcy bazy.

**Baza z wersji sprzed 1.0.0** (sklep postawiony z wersji próbnej szablonu, przed migracjami):
komenda rozpozna ją sama i przyjmie bez ruszania danych. Napisze `Baza pochodzi sprzed migracji
(tryb „push”). Przyjmuję ją bez ruszania danych.`, zrobi kopię, dopisze brakujące tabele i kolumny
i zapamięta, że baza jest w wersji 1.0.0. Jeśli w bazie są tabele, których obecny sklep już nie
używa (np. dawne „Strony” i „Formularze”), puste usunie. **Tabel z danymi sama nie usuwa**:
zatrzyma się z listą i komunikatem `Niczego nie zmieniłem`. Wtedy zrób kopię
(`corepack pnpm backup`) i uruchom:

```bash
corepack pnpm aktualizuj przenies-stare-tabele
```

Dane tych tabel trafią najpierw do osobnego pliku obok bazy
(`dane/sklep-stare-tabele-<data>.db`), komenda sprawdzi liczbę wierszy w kopii i dopiero potem
usunie tabele z bazy. Gdyby dopasowanie którejś tabeli miało usunąć dane, komenda tego nie zrobi:
wypisze ostrzeżenie i skończy się błędem.

### Gdy aktualizacja się nie powiedzie

Komenda kończy się wtedy wierszem z opisem błędu (czerwony `ERROR`) i nie uruchamiaj sklepu.
Kopia sprzed zmian leży obok bazy (`dane/sklep-przed-aktualizacja-<data>.db`). Żeby wrócić do
stanu sprzed aktualizacji:

1. Wróć do poprzedniej wersji kodu (przy ZIP: zamień katalogi z powrotem; przy gicie:
   `git checkout <poprzednia wersja>` i `corepack pnpm install --frozen-lockfile`).
2. Przywróć bazę z kopii zapasowej zrobionej przed aktualizacją
   (`corepack pnpm backup -- --odtworz kopie/kopia-….tar.gz`) albo przemianuj
   `dane/sklep-przed-aktualizacja-<data>.db` na `dane/sklep.db` (przy zatrzymanym sklepie; usuń
   wtedy pliki `dane/sklep.db-wal` i `dane/sklep.db-shm`).
3. Zbuduj i uruchom sklep jak zwykle, a komunikat błędu wyślij autorom szablonu.

### Na komputerze

Po aktualizacji szablonu na komputerze też najpierw uruchom `corepack pnpm aktualizuj` (albo
kreator `corepack pnpm pierwszy-start`), a dopiero potem `corepack pnpm dev`. Tryb `dev` nie zmienia
bazy sam — na bazie bez aktualizacji też się nie uruchomi i poda tę komendę.

### Nowa migracja (dla dewelopera szablonu)

Sprzedawca tego nie robi. Każda zmiana pól lub kolekcji w `src/collections`, `src/globals` czy we
wtyczkach, która zmienia tabele, wymaga migracji — inaczej test dryfu
(`tests/int/baza/migracje.int.spec.ts`) i `aktualizuj` kończą się błędem
`Schemat bazy różni się od kodu sklepu`.

1. Zmień kolekcję.
2. `corepack pnpm migracja:nowa krotki_opis_zmiany --skip-empty` — Payload porównuje kod z ostatnim
   zapisem schematu (`src/migrations/*.json`, baza nie jest potrzebna) i tworzy
   `src/migrations/<data>_krotki_opis_zmiany.ts` z poleceniami SQL, plik `.json` ze stanem schematu
   i dopisuje migrację do `src/migrations/index.ts`. Gdy różnic nie ma, z `--skip-empty` niczego
   nie tworzy (bez tej flagi pyta w terminalu, czy utworzyć pustą migrację).
3. Przeczytaj wygenerowany SQL. Zmiana nazwy pola albo podział kolumny wygląda dla Payload jak
   „usuń starą kolumnę, dodaj nową” — dane by przepadły. Wtedy dopisz w `up` przeniesienie danych
   (``await db.run(sql`UPDATE …`)``) przed usunięciem starej kolumny, a w `CHANGELOG.md` uwagę
   przy aktualizacji. Migracja danych bez zmiany schematu: `corepack pnpm migracja:nowa nazwa
   --force-accept-warning` tworzy pustą migrację do wypełnienia. W migracjach używaj ``db.run(sql`…`)``,
   nie Local API Payload: test dryfu wykonuje je na pustej bazie.
4. `corepack pnpm aktualizuj` na swojej bazie, potem `corepack pnpm test:int`.
5. Stan migracji w bazie: `corepack pnpm migracje:stan`. Nie używaj `payload migrate`,
   `migrate:fresh` ani `migrate:reset` na bazie z danymi — `aktualizuj` robi kopię i nie pyta,
   tamte polecenia nie.

Migracji wydanych sprzedawcom nie zmieniaj ani nie usuwaj — kolejną zmianę zawsze opisuje nowa
migracja. Migracja nie działa w transakcji (SQLite przebudowuje tabele z wyłączonymi kluczami
obcymi), dlatego `aktualizuj` zawsze robi kopię przed pierwszą zmianą.

## Czego nie robić

- **Nie uruchamiaj `corepack pnpm dev` na serwerze i nie wystawiaj go do internetu z komputera**
  (tunelem typu ngrok czy Cloudflare Tunnel ani przekierowaniem portu na routerze). To tryb do pracy
  na komputerze: wolny, pokazuje szczegóły błędów i (z flagą) włącza
  udawaną bramkę płatności, przez którą każdy „opłaci” zamówienie bez pieniędzy. Na serwerze tylko
  `build` i usługa z `start`.
- **Nie wpisuj `PLATNOSCI_TESTOWE=1` na serwerze.** W produkcji ta flaga zatrzymuje start.
- **Nie wpisuj `PROBA_PRODUKCJI_LOKALNIE=1` na serwerze.** Ta flaga służy do prób trybu produkcyjnego
  na własnym komputerze (`corepack pnpm dev:prod`) z adresem `http://localhost`. Na serwerze
  wyłączyłaby sprawdzenie, że adres sklepu jest publiczny i ma `https://`.
- **Nie stawiaj sklepu na hostingu z nietrwałym dyskiem** (serverless). Opis w [HOSTING.md](HOSTING.md).
- Nie otwieraj portu 3210 w zaporze i nie wystawiaj go bez HTTPS.
- Nie uruchamiaj kilku kopii sklepu na tej samej bazie.
- **Nie uruchamiaj bramek (`corepack pnpm bramki`) ani testów przeglądarkowych (`test:e2e`, testy
  dodatkowe) na sklepie z prawdziwymi danymi.** Bramki stawiają sklep na porcie 3210 na Twojej
  bazie `dane/sklep.db`, składają w niej zamówienia testowe (tych zamówień nie da się usunąć)
  i na chwilę podmieniają dane do przelewu; testy dodatkowe zakładają też konta klientów. To narzędzia dla programisty, na osobnej
  kopii kodu z bazą pokazową ([TESTY.md](TESTY.md)). Same testy `corepack pnpm test:int` pracują na
  kopii bazy i Twojej nie zmieniają.

## Gdy coś nie działa

Najpierw zawsze log sklepu:

```bash
journalctl -u sklep -n 100 --no-pager
```

Na bieżąco (wyjście: Ctrl+C): `journalctl -u sklep -f`. Log Caddy: `journalctl -u caddy -n 50 --no-pager`,
log dostępu: `/var/log/caddy/sklep.log`.

| Objaw | Przyczyna i co zrobić |
|---|---|
| Port 3210 zajęty (`EADDRINUSE`) | Działa już inna kopia sklepu. Serwer: `sudo ss -ltnp 'sport = :3210'` pokaże proces; zwykle wystarczy `sudo systemctl restart sklep`, a ręcznie uruchomione `start` zamknij. Windows: `Get-NetTCPConnection -LocalPort 3210` pokaże `OwningProcess`, potem `Stop-Process -Id NUMER` |
| `Brak PAYLOAD_SECRET w pliku .env` albo „Sklep nie wystartuje — popraw konfigurację” | Popraw `.env` według listy z komunikatu, uruchom `corepack pnpm sprawdz-wdrozenie`, potem `sudo systemctl restart sklep` |
| Status usługi `failed`, w logu `corepack` albo `pnpm: not found` | Zła ścieżka w `ExecStart`. Sprawdź `which corepack` i popraw plik usługi, potem `sudo systemctl daemon-reload` i `restart` |
| Klient zgłasza błąd 413 przy wysyłaniu pliku do druku | Proxy przepuszcza mniej niż 21 MiB na `/api/druk-z-pliku`. Część „Wielkość żądań” |
| Błąd 413 przy zapisie w panelu | Za duże żądanie: przy produkcie z bardzo długim opisem skróć opis; przy pliku sprawdź limity (zdjęcie 8 MB, model 30 MB, proxy co najmniej 31 MB, w tej instrukcji 40 MB). Część „Wielkość żądań” |
| Wgrywanie pliku kończy się 401 albo 403 | Pliki przesyła tylko zalogowany administrator. Zaloguj się ponownie w panelu; sprawdź, czy konto ma uprawnienia administratora |
| „Plik jest za duży (limit … MB)” albo „Dozwolone są tylko modele w formacie GLB” | Zmniejsz zdjęcie; model zapisz jako `.glb` (PIERWSZE-KROKI.md) |
| „Zbyt wiele prób. Odczekaj chwilę…” u wszystkich, także w panelu | Za proxy brakuje `ZAUFANE_PROXY=1`. Ustaw, potem `sudo systemctl restart sklep` (restart zeruje też liczniki). Pojedynczy klient: odczekaj do 15 minut |
| Logowanie do panelu wraca do formularza | Adres w przeglądarce różni się od `NEXT_PUBLIC_SERVER_URL` (np. `www`, `http`). Otwieraj dokładnie ten adres; po zmianie zmiennej zbuduj sklep ponownie |
| E-maile nie dochodzą | Część „Poczta”, „Test poczty”: sprawdź spam, log, port, `SMTP_FROM`, SPF i DKIM |
| Biała strona albo błędy strony po aktualizacji | Zatrzymaj sklep, na koncie `sklep` usuń stary wynik budowania: `rm -rf .next`, potem `corepack pnpm build`, uruchom sklep i odśwież przeglądarkę Ctrl+F5 |
| Budowanie przerwane: `Killed`, `heap out of memory` | Za mało pamięci, dodaj swap ([HOSTING.md](HOSTING.md)) |
| Przeglądarka zgłasza błąd certyfikatu | DNS nie wskazuje jeszcze serwera albo porty 80 i 443 są zamknięte. Log Caddy pokazuje szczegóły |
| Płatność Stripe nie zmienia stanu zamówienia | [PLATNOSCI-KROK-PO-KROKU.md](PLATNOSCI-KROK-PO-KROKU.md), koniec części 2 |

## Ograniczenia, o których warto wiedzieć

- Limity prób liczone są w pamięci procesu: restart je zeruje, a kilka instancji sklepu liczy osobno.
  Szablon zakłada jeden proces.
- Rejestracja na zajęty adres e-mail daje ogólny komunikat, ale nadal kończy się błędem: uważny
  napastnik może w ten sposób sprawdzać, czy adres ma konto (ogranicza to limit rejestracji z jednego
  adresu). Pełne ukrycie wymagałoby potwierdzania adresu e-mail przy rejestracji.
- Czas odpowiedzi logowania i prośby o reset hasła jest wyrównywany, żeby nie zdradzał, czy adres ma
  konto: logowanie na nieznany adres liczy atrapę hasha o tym samym koszcie co prawdziwe sprawdzenie,
  a prośba o reset, po której nie pójdzie e-mail, czeka tyle, ile średnio trwała ostatnia wysyłka
  (`src/lib/bezpieczenstwo/czasResetu.ts`). To przybliżenie: po restarcie, do pierwszej wysyłki,
  obowiązuje 0,5 s, a serwer SMTP ma rozrzut czasu. Konta z hashem hasła sprzed aktualizacji Payload
  (mniej iteracji) logują się szybciej do pierwszego udanego logowania.
- Sklep nie wysyła kopii poza serwer sam: `corepack pnpm backup` robi archiwum, przeniesienie go
  gdzie indziej należy do Ciebie.
- E-mail o nowym zamówieniu idzie tylko na jeden adres: „E-mail kontaktowy” z Ustawień sklepu.
  Gdy poczta nie działa, nowe zamówienia nadal widzisz na pulpicie panelu.

## Czego nikt nie sprawdził na żywo

Stan na 14 grudnia 2026 r. Te części są opisane i przemyślane, ale nikt jeszcze nie przeszedł ich
od początku do końca na prawdziwym sprzęcie. Jeśli to zrobisz, daj znać autorom, czy zadziałały.

- **Docker** (`Dockerfile`, `docker-compose.yml`, `docker/`): obraz nie był budowany, kontenery nie
  były uruchamiane, Caddy w compose nie wydał certyfikatu. Sprawdzona jest tylko składnia skryptu
  startowego i pliku compose.
- **Kreator w trybie z pytaniami** (`corepack pnpm pierwszy-start` w zwykłym oknie PowerShella):
  przeszedł od zera i ponownie w trybie bez pytań (zmienne `KREATOR_*`), na Windowsie 11 i Node 22;
  ukryte wpisywanie hasła i pytanie o dane pokazowe nie były klikane przez człowieka. Kreator na
  macOS i Linuksie oraz na Node 24 i 26: nie sprawdzony.
- **`aktualizuj przenies-stare-tabele`** na prawdziwej bazie sklepu z danymi w starych
  tabelach: sprawdzone testem automatycznym (`tests/int/baza/migracje.int.spec.ts`) i na kopii
  bazy próbnej sprzed 14 grudnia 2026 r. (bez starych tabel z danymi), na Windowsie 11 z Node 22.
- **Strażnik bazy przy starcie** (`Sklep nie wystartuje. Baza sklepu wymaga aktualizacji…`):
  sprawdzony z `next start` i `next dev` na Windowsie; w Dockerze i na Linuksie nie uruchamiany.
- **Cała instrukcja na prawdziwym serwerze VPS** (kroki 1–15, Caddy z systemu, cron kopii) i poczta
  przez prawdziwy serwer SMTP: ta wersja dokumentu nie była przechodzona na serwerze.
- **Limit 21 MiB dla `/api/druk-z-pliku` w Caddy i Nginx**: konfiguracja nie była uruchomiona;
  wartości wynikają z limitów w kodzie sklepu.
- **Wolumen `zapytania_o_druk` w Dockerze** (jak cały Docker wyżej).
- **Kopia zapasowa z plikami z zapytań o druk**: `backup` i odtwarzanie mają test automatyczny
  (`corepack pnpm test:narzedzia`), na Windowsie 11 z Node 22; na Linuksie nie były uruchamiane.
