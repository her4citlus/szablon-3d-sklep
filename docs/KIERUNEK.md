# Kierunek wyglądu — szablon sklepu z wydrukami 3D

Sklep pokazowy nazywa się **Warstwa**. Szablon jest dla osób ze społeczności druku 3D, które sprzedają
własne wydruki (gadżety, fidgety, breloki, lampki, rzeczy na biurko). Każdy podmienia nazwę, kolor
i produkty.

## Inspiracje

Wygląd czerpie z dobrych sklepów z wydrukami 3D, sprzętem i przedmiotami użytkowymi:

- zdjęcie produktu rządzi ekranem; kafel = kwadrat z jednolitym tłem; pod kaflem: nazwa, jedna linia
  danych, cena, kropka koloru z **nazwą** koloru; na stronie produktu zwarty panel zakupu obok dużej sceny;
- ścisła siatka szarych kafli, mały spokojny tekst, zero ozdobników;
- jeden mocny kolor marki użyty dużą plamą, grube zaokrąglenia, luz bez infantylności;
- rząd próbek koloru pod produktem;
- kupujący wydruki lubią kolor i wyraziste kafle kategorii — szablon ma umieć być głośny, ale tylko
  zdjęciem i jedną plamą koloru.

## Zasada główna

Produkt i jego kolor są jedyną ozdobą. Interfejs jest cichy: papierowe tło, czarny tekst, jeden akcent.
Znak rozpoznawczy szablonu: **obracany model 3D, który zmienia kolor po kliknięciu próbki filamentu**.

## Tokeny

Dwa motywy przełączane w ustawieniach sklepu, akcent wybierany z pięciu gotowych.

| Token | Jasny (domyślny) | Nocny |
|---|---|---|
| `--tlo` | `#F3F1EA` | `#0B0E14` |
| `--kafel` (tło zdjęć) | `#E8E5DA` | `#161B25` |
| `--powierzchnia` | `#FFFFFF` | `#11151D` |
| `--tusz` | `#17181C` | `#F1F2F4` |
| `--cichy` (tekst drugorzędny) | `#5F626A` | `#9BA3B1` |
| `--linia` | `#D9D5C8` | `#252C39` |
| `--akcent` | `#FF5B24` | `#FFC421` |
| `--na-akcencie` | `#17181C` | `#17181C` |

Akcenty do wyboru: pomarańcz `#FF5B24`, żółty `#FFC421`, kobalt `#2F5BFF` (tekst na nim biały), zieleń `#1FA971`,
róż `#FF6FAE`. Kolor tekstu na akcencie liczymy z kontrastu (min. 4.5:1), nie na oko.

- **Czcionki: dwie rodziny.** Nagłówki „Bricolage Grotesque” (600–800, ciasny tracking), reszta „Onest” (400–600).
  Ładowane lokalnie przez `next/font`, z polskimi znakami. Liczby w cenach i tabelach tabelaryczne.
- **Skala:** 64 / 44 / 28 / 20 / 16 / 13 px. Tekst podstawowy 16 px, interlinia 1.5.
- **Zaokrąglenia:** kafle 20 px, pola i przyciski 12 px, próbki koloru i licznik koszyka pełne koło.
- **Odstępy:** siatka 4 px; sekcje co 96 px (telefon 56 px); szerokość treści do 1320 px.
- **Cień:** jeden, miękki, tylko pod elementami unoszącymi się nad stroną (szuflada koszyka, panel zakupu na telefonie).
- **Ikony:** Lucide, kreska 1.75. Żadnych emoji w interfejsie.
- **Ruch:** 150–250 ms, tylko `opacity` i `transform`; model obraca się powoli; `prefers-reduced-motion` wyłącza obrót.

## Gdzie wolno użyć akcentu

Główny przycisk ekranu (Dodaj do koszyka, Zamawiam i płacę), licznik koszyka, obwódka wybranej próbki, aktywny filtr.
Jedna duża plama akcentu na stronę (scena modelu w nagłówku strony głównej albo pas „druk z własnego pliku”).
Nigdzie indziej.

## Ekrany

- **Kafel produktu:** kwadrat w `--kafel`, zdjęcie z przezroczystym tłem na ok. 78% kafla; pod spodem nazwa (600),
  linia „PLA · 180 mm”, cena „39,00 zł”, do 5 kropek koloru (+N). Najazd: drugie zdjęcie. Bez unoszenia i cieni.
- **Strona główna:** nagłówek; góra dzielona — tekst z jednym przyciskiem po lewej, żywy model 3D na plamie akcentu
  po prawej z próbkami koloru; nowości (siatka 4 kolumn); 3 kafle kategorii z dużym napisem; „Jak to działa” jako
  3 ponumerowane kroki; pas druku na zamówienie; pytania i odpowiedzi; stopka z regulaminem, prywatnością i zwrotami.
- **Katalog:** filtry jako pigułki (kategoria, materiał), sortowanie, siatka 4/3/2 kolumn.
- **Produkt:** po lewej duża scena z przełącznikiem „Zdjęcia | 3D”; po prawej przyklejona kolumna: okruszki, nazwa,
  cena, krótki opis, „Kolor filamentu” (próbki + nazwa wybranego), rozmiar (segmenty), ilość, przycisk na całą
  szerokość, linia o czasie realizacji, harmonijka: opis, specyfikacja (tabela), dostawa i zwroty.
  Telefon: przyklejony dolny pasek z ceną i przyciskiem.
- **Koszyk:** szuflada z prawej. **Zamówienie:** jedna strona, sekcje Dane → Dostawa → Płatność, podsumowanie
  przyklejone z boku. **Potwierdzenie:** numer zamówienia i co dalej.
- **Panel sprzedawcy:** panel silnika w barwach sklepu; pulpit: zamówienia do wysłania, przychód z 30 dni,
  kończące się filamenty, ostatnie zamówienia.

## Tekst

Po polsku, z polskimi znakami, zdania zamiast haseł. Konkret zamiast reklamy: „Drukujemy w 3–5 dni roboczych”,
nie „Odkryj świat wyjątkowych gadżetów”. Bez wykrzykników. Przycisk mówi, co się stanie.

## Zakazy

Gradienty (także na tekście), poświaty, szkło i rozmycia tła, cienie tekstu, emoji, karty w kartach, plakietki
„NOWOŚĆ/HIT” na każdym kaflu, trzecia rodzina czcionek, akcent poza dozwolonymi miejscami, ikony w kolorowych
kółkach nad każdym nagłówkiem, sekcje „zaufali nam” z wymyślonymi logotypami i opiniami, liczby bez pokrycia
(„10 000+ klientów”), lorem ipsum, wyśrodkowane ściany tekstu, animacje wejścia na każdym elemencie.

Część tych zasad (czcionki, gradienty, emoji, cienie tekstu, rozmycia, akcent, lorem ipsum) sprawdza
automatycznie bramka B7 — [docs/BRAMKI.md](BRAMKI.md).
