# Bramki jakości

Bramki to siedem automatycznych sprawdzianów szablonu, uruchamianych jedną komendą. Każda daje wynik
0/1 (zielona albo czerwona) i liczy się osobno — o wyniku decyduje skrypt, nie opinia. Szczegóły
każdego testu, trasy i identyfikatory, na których stoją testy przeglądarkowe, są w
[docs/TESTY.md](TESTY.md).

> **Bramek nie uruchamiaj na sklepie z prawdziwymi danymi.** B2, B4 i B6 stawiają serwer na bazie
> `dane/sklep.db`, składają w niej zamówienia testowe (nie da się ich usunąć), zakładają konta i na
> chwilę podmieniają dane do przelewu. Uruchamiaj je na osobnej kopii kodu z bazą pokazową
> (`corepack pnpm seed`). Testy integracyjne z B3 pracują na kopii bazy i nie zmieniają `dane/sklep.db`.

## Co sprawdza każda bramka

| Nr | Bramka | Jak sprawdzana |
|---|---|---|
| B1 | budowanie, typy, lint | `next build`, `tsc --noEmit`, eslint — kod wyjścia 0 |
| B2 | ścieżka zakupu | Playwright: katalog → produkt → kolor i rozmiar → koszyk → zamówienie → płatność dostawcą testowym → zamówienie widoczne w panelu; telefon 375 px i ekran 1440 px |
| B3 | bezpieczeństwo | testy: gość nie czyta zamówień ani klientów; klient nie czyta cudzych zamówień; cena liczona na serwerze (podmieniona cena w żądaniu nic nie daje); webhook płatności bez poprawnego podpisu odrzucony; panel wymaga logowania; dostawca testowy wyłączony w trybie produkcyjnym; gitleaks bez znalezisk |
| B4 | dostępność | axe: 0 usterek poważnych i krytycznych na stronie głównej, katalogu, produkcie, koszyku, zamówieniu |
| B5 | szybkość | build produkcyjny lokalnie: LCP < 2,5 s, CLS < 0,1 na stronie głównej i produkcie (telefon) |
| B6 | układ | brak poziomego przewijania przy 375 / 768 / 1440 px, zero błędów w konsoli |
| B7 | anty-slop | skrypt liczy: rodziny czcionek ≤ 2, zero gradientów, zero emoji w interfejsie, zero `text-shadow` i rozmyć, akcent tylko w dozwolonych selektorach, zero lorem ipsum |

Zasady wyglądu, które sprawdza B7, opisuje [docs/KIERUNEK.md](KIERUNEK.md) (części „Tokeny”, „Gdzie
wolno użyć akcentu” i „Zakazy”); listę dozwolonych selektorów akcentu trzyma
`narzedzia/antyslop.config.json`.

## Jak uruchomić

Przed pierwszym przebiegiem baza musi mieć aktualny schemat i dane pokazowe:

```powershell
corepack pnpm aktualizuj
```

```powershell
corepack pnpm seed
```

Potem:

| Komenda | Co robi |
|---|---|
| `corepack pnpm bramki` | wszystkie bramki po kolei, tabela w konsoli i `narzedzia/_robocze/bramki.json` |
| `corepack pnpm bramki --tylko B1,B7` | tylko wybrane (prefiks: `B3` = `B3` i `B3-gitleaks`) |
| `corepack pnpm bramki --plan` | wypisuje, co by uruchomił, nic nie robi |
| `corepack pnpm bramki --b2-na-produkcji` | B2 na buildzie produkcyjnym zamiast na serwerze dev |
| `corepack pnpm antyslop` | sama bramka B7 (`--json` dla maszyn) |
| `corepack pnpm test:narzedzia` | testy skryptów bramek (B7, ocena B3) i kopii zapasowej |

Kod wyjścia 0 jest tylko wtedy, gdy wszystkie wybrane bramki są zielone. Czerwona bramka nie przerywa
pozostałych. Logi: `narzedzia/_robocze/bramki-logi/<bramka>.log` (katalog `narzedzia/_robocze` jest
pomijany przez gita).

Wymagania:

- **gitleaks** w `PATH` dla `B3-gitleaks`; bez niego bramka ma stan `brak`, który liczy się jak czerwona;
- **systemowy Chrome** dla bramek przeglądarkowych (Playwright z `channel: 'chrome'`, bez pobierania
  przeglądarek Playwright);
- konto administratora z `.env` (`SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`) i dane z `corepack pnpm seed`
  dla B2, B4 i B6.

## Port 3210

| Bramka | Serwer |
|---|---|
| B1, B3, B3-gitleaks, B7 | bez serwera, port niepotrzebny |
| B4, B5, B6 | build produkcyjny (`corepack pnpm start`) na porcie 3210 |
| B2 | serwer dev (`corepack pnpm dev`) na porcie 3210, z dostawcą `testowy` |

Skrypt sam uruchamia serwer i zatrzymuje **tylko własny proces** (po PID, z procesami potomnymi). Gdy
port 3210 jest zajęty — np. działa na nim Twój sklep — bramki przeglądarkowe są czerwone z powodem
„port zajęty”, a cudzego serwera skrypt nie rusza. Zatrzymaj wtedy własny serwer albo uruchom tylko
bramki bez portu: `corepack pnpm bramki --tylko B1,B3,B7`.

B2 działa na serwerze dev, bo dostawca `testowy` przy `NODE_ENV=production` się nie rejestruje
([docs/PLATNOSCI.md](PLATNOSCI.md)). Skrypt sam ustawia serwerowi produkcyjnemu
`PROBA_PRODUKCJI_LOKALNIE=1` i `PLATNOSCI_TESTOWE=0`, a serwerowi dev `PLATNOSCI_TESTOWE=1`.

## Czego bramki nie przepuszczą

- **Brak testów = czerwona:** 0 testów w raporcie, brak raportu albo pominięty test.
- **B3:** pominięty test (`skip`, `todo`, warunek w trakcie, plik testów, który się nie wczytał) czerwieni
  bramkę, chyba że jest na liście `WYJATKI_POMINIETYCH` w `narzedzia/lib/ocena-b3.mjs` (plik, pełna nazwa
  testu i uzasadnienie). Przed testami B3 i B7 skrypt sprawdza testami własną ocenę, żeby zepsuta ocena
  nie dała fałszywej zieleni.
- Testy przeglądarkowe nie mają ponowień (`retries: 0`): bramka ma przechodzić za pierwszym razem.

Progów i testów nie zmienia się po to, żeby bramka przeszła. Zmiana listy miejsc, w których wolno użyć
akcentu, to zmiana `narzedzia/antyslop.config.json`, a nie obejście w kodzie.
