# Gdzie postawić sklep

Ten plik pomaga wybrać serwer, zanim przejdziesz do instalacji ([WDROZENIE.md](WDROZENIE.md)).
Nie podaje cen ani nazw jedynych słusznych firm: oferty zmieniają się często, sprawdź je
u dostawcy w dniu zakupu.

## Czego sklep potrzebuje

1. **Programu, który działa bez przerwy.** Sklep to proces Node.js uruchomiony poleceniem
   `corepack pnpm start`, który cały czas czeka na klientów. Zwykły hosting „na PHP” (taki jak pod
   WordPressa) się nie nada.
2. **Trwałego dysku.** Baza danych to jeden plik `dane/sklep.db`. Zdjęcia i modele 3D z panelu
   trafiają do katalogów `public/media` i `public/modele3d`. Te pliki muszą przetrwać restart
   i aktualizację. Do tego dochodzi katalog `kopie/` na kopie zapasowe.
3. **Pamięci na budowanie.** Przed uruchomieniem sklep trzeba zbudować (`corepack pnpm build`).
   Skrypt budowania pozwala programowi zająć do około 8 GB pamięci (`--max-old-space-size=8000`
   w `package.json`). W praktyce budowanie zużywa zwykle kilka GB. Na serwerze z 1–2 GB pamięci
   budowanie najczęściej zostaje przerwane komunikatem `Killed` albo `JavaScript heap out of memory`.
   Sam działający sklep potrzebuje dużo mniej.
4. **Miejsca na dysku.** Kod z bibliotekami zajmuje około 1–2 GB, do tego zdjęcia, modele 3D
   i kopie zapasowe. Przyjmij co najmniej 20 GB.
5. **Domeny i HTTPS.** Adres w rodzaju `twoj-sklep.pl` i certyfikat. Certyfikat załatwia za darmo
   program Caddy (opis w WDROZENIE.md).

## Mały serwer i budowanie

Masz serwer z małą ilością pamięci? Są dwa wyjścia.

**Plik wymiany (swap).** To miejsce na dysku, którego system używa jak dodatkowej pamięci, gdy
zabraknie zwykłej. Budowanie trwa wtedy dłużej, ale się kończy. Na Ubuntu lub Debianie 4 GB swapu
dodajesz tak (każda linia osobno):

```bash
sudo fallocate -l 4G /swapfile
```

```bash
sudo chmod 600 /swapfile
```

```bash
sudo mkswap /swapfile
```

```bash
sudo swapon /swapfile
```

```bash
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

Sprawdzenie: `free -h` pokazuje w wierszu `Swap` około 4 GB. Ostatnia linia sprawia, że swap
zostaje po restarcie serwera.

**Budowanie na innym komputerze.** Można zbudować sklep na mocniejszej maszynie z Linuksem i wgrać
na serwer gotowy katalog `.next`. Ta droga wymaga tej samej wersji kodu, tego samego
`NEXT_PUBLIC_SERVER_URL` w `.env` podczas budowania i tej samej wersji Node.js. Szablon nie ma do tego
gotowego skryptu i ta droga nie była sprawdzana. Jeśli zaczynasz, wybierz swap.

## Dlaczego nie hosting „serverless”

Usługi typu Vercel, Netlify albo „funkcje w chmurze” uruchamiają sklep na chwilę, na każde
wejście, i po chwili wszystko kasują. Plik bazy i wgrane zdjęcia znikałyby przy każdym wdrożeniu
albo restarcie. Taki hosting wymaga zewnętrznej bazy danych i osobnego magazynu plików, czego ten
szablon nie konfiguruje. Do tego sklep liczy limity prób logowania w pamięci jednego procesu, więc
działa poprawnie tylko jako jeden stale działający program.

## VPS czy platforma z dyskiem

| | VPS (serwer wirtualny) | Platforma aplikacji z trwałym wolumenem |
|---|---|---|
| Co to jest | wynajęty komputer z Linuksem, do którego łączysz się przez SSH | usługa, która sama buduje i uruchamia aplikację; dysk trwały („wolumen”) dokupujesz |
| Co robisz sam | instalacja Node.js, zapora, Caddy, aktualizacje systemu | ustawienie komend budowania i startu, podłączenie wolumenu |
| Zgodność z tą instrukcją | pełna: WDROZENIE.md opisuje właśnie VPS z Ubuntu lub Debianem | częściowa: każda platforma ma własne ustawienia |
| Kopie zapasowe | `corepack pnpm backup` i cron (opis w WDROZENIE.md) | zależnie od platformy; `backup` działa, jeśli masz dostęp do konsoli |
| Pułapki | trzeba samemu dbać o aktualizacje systemu | sklep zapisuje pliki w trzech miejscach (baza z `DATABASE_URL`, domyślnie `dane/`, oraz `public/media`, `public/modele3d`); jeśli platforma daje jeden wolumen, bazę przeniesiesz zmienną `DATABASE_URL`, ale katalogi plików trzeba tam przekierować dowiązaniami, czego szablon nie robi sam; sklep słucha na stałym porcie 3210, który trzeba podać platformie |

Przy pierwszym sklepie wybierz VPS: instrukcja prowadzi przez wszystkie kroki.

**Docker.** Szablon ma `Dockerfile` i `docker-compose.yml` (sklep i Caddy z HTTPS, dane w czterech
wolumenach: baza, zdjęcia, modele 3D, kopie). To wygodna droga, jeśli znasz Dockera albo platforma
uruchamia kontenery. Ta droga nie była jeszcze sprawdzona na żywo; opis:
[WDROZENIE.md](WDROZENIE.md), „Uruchomienie w Dockerze”. Kontener buduje sklep przy pierwszym
starcie, więc potrzebuje tyle samo pamięci co budowanie na serwerze (punkt 3 wyżej).

Na co patrzeć przy VPS:

- system Ubuntu LTS albo Debian (instrukcja jest dla nich);
- co najmniej 2 GB pamięci, a lepiej 4 GB; przy 2 GB dodaj swap;
- co najmniej 20 GB dysku SSD;
- serwer w Europie, najlepiej w Polsce albo w sąsiednim kraju (szybsza strona dla klientów);
- możliwość zrobienia „snapshotu” (migawki całego serwera) jest miłym dodatkiem, ale nie zastępuje
  kopii z `corepack pnpm backup` przechowywanych poza serwerem.

**Rząd wielkości kosztów (orientacyjnie, sprawdź aktualne ceny):** mały VPS z 2–4 GB pamięci
kosztuje zwykle od kilkunastu do kilkudziesięciu złotych miesięcznie. Domena `.pl` to zwykle
kilkadziesiąt złotych rocznie, przy czym pierwszy rok bywa tańszy niż kolejne. Do tego może dojść
poczta w domenie albo usługa wysyłki e-maili (często z darmowym pakietem dla małej liczby wiadomości)
i prowizje operatora płatności.

## Domowy komputer albo NAS

Technicznie się da, ale klienci muszą mieć dostęp do Twojej sieci domowej z internetu. Potrzebny
jest stały publiczny adres IP albo tunel, przekierowanie portów 80 i 443 na routerze i komputer
włączony całą dobę. Instrukcja tego nie opisuje. Jeśli to Twój pierwszy sklep, weź VPS.

**Nigdy nie wystawiaj do internetu sklepu uruchomionego przez `corepack pnpm dev`**, ani tunelem
(ngrok, Cloudflare Tunnel i podobne), ani przekierowaniem portu. Tryb `dev` jest tylko do pracy na
własnym komputerze: pokazuje szczegóły błędów, a z `PLATNOSCI_TESTOWE=1` każdy mógłby „opłacić”
zamówienie bez pieniędzy. Klientom pokazujesz tylko zbudowany sklep (`build` i `start`) za HTTPS.

## Następny krok

Masz serwer i domenę? Przejdź do [WDROZENIE.md](WDROZENIE.md).
