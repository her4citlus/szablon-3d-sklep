/**
 * Lista kontrolna uruchomienia sklepu. Stan każdego punktu jest ustalany na serwerze; do widoku
 * (i przeglądarki) trafiają wyłącznie teksty i znaczniki gotowe / do zrobienia — żadnych wartości
 * z `.env` (haseł, kluczy, adresów serwera poczty).
 *
 * Punkty o pliku `.env` oceniają te same funkcje co `pnpm sprawdz-wdrozenie`
 * (`src/lib/bezpieczenstwo/srodowisko.mjs`): błąd albo ostrzeżenie tam = „do zrobienia” tutaj.
 */
import fs from 'fs/promises'
import path from 'path'
import type { Payload } from 'payload'

import {
  MIN_DLUGOSC_SEKRETU,
  sprawdzAdres,
  sprawdzProxy,
  sprawdzSekret,
  sprawdzStripe,
} from '@/lib/bezpieczenstwo/srodowisko.mjs'
import { czyEmailPrzykladowy } from '@/lib/zamowienie/poczta'
import type { IdDokumentu } from '@/lib/zamowienie/typy'
import { czyHasloZInstalacji } from '@/panel/bezpieczenstwo/hasloInstalacyjne'
import { czyDanePrzelewuKompletne } from '@/platnosci/przelew'
import { znajdzDostawce } from '@/platnosci/rejestr'

export type StanPunktu = 'gotowe' | 'do-zrobienia' | 'informacja'

export interface PunktListy {
  klucz: string
  tytul: string
  /** Zdania po ludzku: co jest nie tak i co zrobić. Bez nazw zmiennych i plików konfiguracji. */
  opis: string
  /**
   * Nazwy techniczne (zmienne w pliku `.env`, polecenia) dla osoby, która stawia sklep — widok
   * pokazuje je na końcu punktu jako wskazówkę. Tylko w stanie „do zrobienia” i „informacja”.
   */
  wskazowka?: string
  stan: StanPunktu
  /** Odnośnik do miejsca w panelu, w którym da się to załatwić. */
  adres?: string
  etykietaAdresu?: string
}

export interface ListaKontrolna {
  punkty: PunktListy[]
  /** Ile punktów wymaga działania (bez informacyjnych). */
  doZrobienia: number
}

type Srodowisko = Record<string, string | undefined>

const USTAWIENIA = '/admin/globals/ustawienia-sklepu'

/**
 * `tytul`, `opis` i `wskazowka` opisują stan „do zrobienia” (co trzeba zrobić), `tytulGotowe`
 * i `opisGotowe` — stan „gotowe” (bez wskazówki: nic nie trzeba ustawiać). Bez `tytulGotowe` tytuł
 * jest wspólny (nazwa rzeczy, np. „Dane sprzedawcy”).
 */
const punkt = (
  gotowe: boolean,
  dane: Omit<PunktListy, 'stan'> & { opisGotowe: string; tytulGotowe?: string },
): PunktListy => {
  const { opisGotowe, tytulGotowe, ...reszta } = dane
  return gotowe
    ? { klucz: reszta.klucz, tytul: tytulGotowe ?? reszta.tytul, opis: opisGotowe, stan: 'gotowe' }
    : { ...reszta, stan: 'do-zrobienia' }
}

const tekst = (wartosc: string | undefined): string => wartosc?.trim() ?? ''

interface DaneSzablonu {
  produkty?: { slug?: unknown }[]
  sklep?: { email?: unknown; sprzedawca?: Record<string, unknown> }
}

/** Plik danych pokazowych szablonu (`dane/sklep.json`); pusty obiekt, gdy go nie ma. */
async function daneSzablonu(): Promise<DaneSzablonu> {
  try {
    const tresc = await fs.readFile(path.resolve(process.cwd(), 'dane/sklep.json'), 'utf8')
    return JSON.parse(tresc) as DaneSzablonu
  } catch {
    return {}
  }
}

/** Slugi produktów pokazowych z `dane/sklep.json` (plik szablonu); pusta lista, gdy go nie ma. */
async function slugiPokazowe(): Promise<string[]> {
  return ((await daneSzablonu()).produkty ?? [])
    .map((p) => p.slug)
    .filter((s): s is string => typeof s === 'string')
}

type DaneSprzedawcy = { [pole in 'nazwa' | 'ulica' | 'kodPocztowy' | 'miasto']?: string | null }

/** Czy sprzedawca ma nadal nazwę albo adres z danych przykładowych szablonu. */
async function czySprzedawcaPrzykladowy(
  sprzedawca: DaneSprzedawcy | null | undefined,
): Promise<boolean> {
  const przyklad = (await daneSzablonu()).sklep?.sprzedawca
  if (!sprzedawca || !przyklad) return false
  const pola = ['nazwa', 'ulica'] as const
  return pola.some((pole) => {
    const wzor = typeof przyklad[pole] === 'string' ? (przyklad[pole] as string).trim() : ''
    return wzor !== '' && sprzedawca[pole]?.trim() === wzor
  })
}

type StanEmaila = 'wlasny' | 'brak' | 'przykladowy'

/**
 * E-mail kontaktowy sklepu: na niego idą powiadomienia o zamówieniach. Przykładowy to domena
 * zastrzeżona do przykładów (`czyEmailPrzykladowy`) albo adres z danych szablonu (`dane/sklep.json`).
 */
async function stanEmaila(email: string | null | undefined): Promise<StanEmaila> {
  const adres = email?.trim().toLowerCase() ?? ''
  if (!adres) return 'brak'
  const zSzablonu = (await daneSzablonu()).sklep?.email
  const jakWSzablonie = typeof zSzablonu === 'string' && zSzablonu.trim().toLowerCase() === adres
  return czyEmailPrzykladowy(adres) || jakWSzablonie ? 'przykladowy' : 'wlasny'
}

const OPIS_EMAILA: Record<Exclude<StanEmaila, 'wlasny'>, string> = {
  brak: 'Pole „E-mail kontaktowy” (zakładka Sklep) jest puste — na ten adres sklep wysyła powiadomienia o nowych zamówieniach.',
  przykladowy:
    '„E-mail kontaktowy” (zakładka Sklep) to adres przykładowy — powiadomienia o nowych zamówieniach nie dojdą, a klienci zobaczą go w stopce. Wpisz swój adres.',
}

const POLA_SPRZEDAWCY = [
  ['nazwa', 'imię i nazwisko albo nazwa firmy'],
  ['ulica', 'ulica z numerem'],
  ['kodPocztowy', 'kod pocztowy'],
  ['miasto', 'miejscowość'],
] as const

/** Puste pola danych sprzedawcy, nazwane tak jak w ustawieniach. */
function brakiSprzedawcy(sprzedawca: DaneSprzedawcy | null | undefined): string[] {
  return POLA_SPRZEDAWCY.filter(([pole]) => !sprzedawca?.[pole]?.trim()).map(([, nazwa]) => nazwa)
}

function punktSprzedawcy(
  sprzedawca: DaneSprzedawcy | null | undefined,
  przykladowy: boolean,
  email: StanEmaila,
): PunktListy {
  const kompletny = Boolean(
    sprzedawca?.nazwa?.trim() &&
    sprzedawca?.ulica?.trim() &&
    sprzedawca?.kodPocztowy?.trim() &&
    sprzedawca?.miasto?.trim(),
  )
  const opisDanych = przykladowy
    ? 'Dane sprzedawcy to nadal przykład z szablonu („Perun Przykładowy”, „ul. Przykładowa”). Wpisz swoją nazwę i adres — pokazują je stopka, Kontakt, Regulamin, Polityka prywatności, e-mail z potwierdzeniem zamówienia i wzór formularza odstąpienia. Sprawdź też adres do zwrotów i miejsce odbioru osobistego (Ustawienia → Dostawy).'
    : `Brakuje: ${brakiSprzedawcy(sprzedawca).join(', ')}. Nazwa i adres sprzedawcy muszą być w stopce, regulaminie, e-mailu z potwierdzeniem zamówienia i we wzorze formularza odstąpienia. Wymaga ich prawo konsumenckie i operatorzy płatności. Dopóki ich nie ma, strony sklepu po prostu je pomijają.`
  const daneGotowe = kompletny && !przykladowy
  const opis = [daneGotowe ? null : opisDanych, email === 'wlasny' ? null : OPIS_EMAILA[email]]
    .filter(Boolean)
    .join(' ')
  return punkt(daneGotowe && email === 'wlasny', {
    klucz: 'sprzedawca',
    tytul: 'Dane sprzedawcy',
    opis,
    opisGotowe: 'Nazwa, adres i e-mail kontaktowy sprzedawcy są uzupełnione.',
    adres: USTAWIENIA,
    etykietaAdresu: daneGotowe
      ? 'Otwórz ustawienia, zakładka Sklep'
      : 'Otwórz ustawienia, zakładka Sprzedawca',
  })
}

/** Sprawy, o które sprzedawca powinien zapytać prawnika przy sprawdzaniu dokumentów. */
const PYTANIA_DO_PRAWNIKA =
  'Zapytaj szczególnie: czy prawo odstąpienia od umowy nie przysługuje przy rzeczach z własnym napisem i wydrukach z pliku klienta; czy e-mail z potwierdzeniem zamówienia z odnośnikami do dokumentów wystarcza jako trwały nośnik; jak publikować i ukrywać opinie; czy dane sprzedawcy (np. adres domowy bez firmy) mogą być w tej formie publiczne; co zmienia przekazywanie danych do Discorda, jeśli włączysz powiadomienia.'

function punktDokumentow(obowiazujeOd: string | null | undefined): PunktListy {
  return punkt(Boolean(obowiazujeOd), {
    klucz: 'dokumenty',
    tytul: 'Sprawdź regulamin i politykę prywatności',
    tytulGotowe: 'Regulamin i polityka prywatności',
    opis: `Regulamin, Zwroty i reklamacje, Polityka prywatności, wzór formularza odstąpienia i e-mail z potwierdzeniem zamówienia to wzory, nie porada prawna. Przeczytaj je na stronie sklepu, daj do sprawdzenia prawnikowi, a potem wpisz datę „obowiązują od” w ustawieniach (zakładka Zwroty i dokumenty). ${PYTANIA_DO_PRAWNIKA}`,
    opisGotowe:
      'Dokumenty sklepu mają datę obowiązywania. Gdy zmienisz zasady sklepu, sprawdź je ponownie i zmień datę.',
    adres: USTAWIENIA,
    etykietaAdresu: 'Otwórz ustawienia, zakładka Zwroty i dokumenty',
  })
}

async function ileProduktowPokazowych(payload: Payload): Promise<number> {
  const slugi = await slugiPokazowe()
  if (slugi.length === 0) return 0
  const wynik = await payload.count({
    collection: 'products',
    where: { slug: { in: slugi } },
    overrideAccess: true,
  })
  return wynik.totalDocs
}

function punktAdresu(env: Srodowisko, produkcja: boolean): PunktListy {
  if (!produkcja) {
    return {
      klucz: 'adres',
      tytul: 'Adres sklepu',
      opis: 'Sklep działa teraz w trybie próbnym na tym komputerze. Zanim wpuścisz klientów, ustaw publiczny adres sklepu zaczynający się od https://.',
      wskazowka: 'NEXT_PUBLIC_SERVER_URL w pliku .env.',
      stan: 'informacja',
    }
  }
  return punkt(sprawdzAdres(env).poziom === 'dobrze', {
    klucz: 'adres',
    tytul: 'Adres sklepu',
    opis: 'Sklep jest uruchomiony dla klientów, ale nie ma publicznego adresu zaczynającego się od https:// (adres jest pusty, wskazuje na ten komputer albo zaczyna się od http://). Odnośniki w e-mailach nie zadziałają u klientów, a bez szyfrowania hasła idą otwartym tekstem. Ustaw adres https://twoja-domena i uruchom sklep ponownie.',
    wskazowka:
      'NEXT_PUBLIC_SERVER_URL w pliku .env. Przy próbie na własnym komputerze (PROBA_PRODUKCJI_LOKALNIE=1) ten punkt zostaje do zrobienia — na serwerze tej flagi nie ma.',
    opisGotowe: 'Sklep ma publiczny adres zaczynający się od https://.',
  })
}

const TYTUL_PROXY = 'Serwer pośredniczący (proxy)'

function punktProxy(env: Srodowisko, produkcja: boolean): PunktListy {
  if (!produkcja) {
    return {
      klucz: 'proxy',
      tytul: TYTUL_PROXY,
      opis: 'Jeśli przed sklepem stoi serwer pośredniczący (np. Caddy albo Nginx, który zapewnia adres https://), sklep musi o nim wiedzieć. Inaczej widzi wszystkich klientów pod jednym adresem i dzieli między nich jeden limit prób logowania i zamówień.',
      wskazowka:
        'ZAUFANE_PROXY w pliku .env: 1, gdy przed sklepem stoi jeden taki serwer (reverse proxy); 0, gdy sklep sam przyjmuje połączenia od klientów.',
      stan: 'informacja',
    }
  }
  // Ten sam komunikat co w `pnpm sprawdz-wdrozenie`: obejmuje 0 za https, złą wartość i n > 2.
  const wynik = sprawdzProxy(env)
  return punkt(wynik.poziom === 'dobrze', {
    klucz: 'proxy',
    tytul: TYTUL_PROXY,
    opis: 'Ustawienie serwera pośredniczącego wygląda na błędne. Od niego zależy, czy sklep odróżnia klientów: przy złym ustawieniu wszyscy dzielą jeden limit prób logowania i zamówień albo da się ten limit obejść.',
    wskazowka: wynik.komunikat,
    opisGotowe: 'Sklep odróżnia klientów: każdy ma własny limit prób logowania i zamówień.',
  })
}

function punktSekretu(env: Srodowisko): PunktListy {
  return punkt(sprawdzSekret(env, 'PAYLOAD_SECRET', true).poziom === 'dobrze', {
    klucz: 'sekret',
    tytul: 'Sekret sklepu',
    opis: `Tajny klucz, którym sklep zabezpiecza logowanie, jest za krótki. Ustaw losowy ciąg co najmniej ${MIN_DLUGOSC_SEKRETU} znaków i uruchom sklep ponownie. Po zmianie wszyscy muszą zalogować się od nowa.`,
    wskazowka: 'PAYLOAD_SECRET w pliku .env (spacje na początku i końcu się nie liczą).',
    opisGotowe: 'Sekret chroniący logowanie ma wystarczającą długość.',
  })
}

type OpisProblemu = Pick<PunktListy, 'opis' | 'wskazowka'>

function opisProblemuStripe(poziom: string | undefined, maKlucz: boolean): OpisProblemu {
  if (!maKlucz) {
    return {
      opis: 'Połączenie ze Stripe jest niepełne: brakuje klucza konta, więc płatność kartą i BLIK-iem pozostaje wyłączona. Dopisz klucz albo usuń drugie ustawienie Stripe.',
      wskazowka: 'jest STRIPE_WEBHOOK_SECRET, brakuje STRIPE_SECRET_KEY w pliku .env.',
    }
  }
  return poziom === 'blad'
    ? {
        opis: 'Połączenie ze Stripe jest niepełne: sklep nie dostanie od Stripe potwierdzeń wpłat, więc płatność kartą i BLIK-iem pozostaje wyłączona.',
        wskazowka: 'brakuje STRIPE_WEBHOOK_SECRET (sekretu webhooka) w pliku .env.',
      }
    : {
        opis: 'Sklep jest uruchomiony dla klientów z testowym kontem Stripe: klient przejdzie płatność, ale pieniądze nie zostaną pobrane. Ustaw klucze z trybu produkcyjnego Stripe.',
        wskazowka:
          'STRIPE_SECRET_KEY zaczyna się od sk_test_; wpisz klucz sk_live_ i sekret webhooka (STRIPE_WEBHOOK_SECRET) z trybu produkcyjnego.',
      }
}

function punktStripe(env: Srodowisko, produkcja: boolean): PunktListy {
  const maKlucz = Boolean(tekst(env.STRIPE_SECRET_KEY))
  if (!maKlucz && !tekst(env.STRIPE_WEBHOOK_SECRET)) {
    return {
      klucz: 'stripe',
      tytul: 'Płatności online (Stripe)',
      opis: 'Płatność kartą i BLIK-iem nie jest włączona. To nie błąd — sklep przyjmuje przelewy, a wpłaty zaznaczasz ręcznie. Żeby ją włączyć, połącz sklep z kontem Stripe.',
      wskazowka: 'STRIPE_SECRET_KEY i STRIPE_WEBHOOK_SECRET w pliku .env.',
      stan: 'informacja',
    }
  }
  const [wynik] = sprawdzStripe(env)
  // Klucz sk_test_ to ostrzeżenie tylko w produkcji; na komputerze do prób jest właściwy.
  // Sam sekret webhooka bez klucza to ostrzeżenie zawsze (Stripe po cichu wyłączony).
  const problem =
    !maKlucz || wynik?.poziom === 'blad' || (produkcja && wynik?.poziom === 'ostrzezenie')
  return punkt(!problem, {
    klucz: 'stripe',
    tytul: 'Płatności online (Stripe)',
    ...opisProblemuStripe(wynik?.poziom, maKlucz),
    opisGotowe:
      'Stripe jest skonfigurowany: klient może zapłacić kartą lub BLIK-iem, a zamówienie samo zmieni stan na opłacone.',
  })
}

function punktPlatnosciTestowej(): PunktListy {
  return punkt(znajdzDostawce('testowy') === null, {
    klucz: 'platnosc-testowa',
    tytul: 'Wyłącz płatność testową',
    tytulGotowe: 'Płatność testowa wyłączona',
    opis: 'Płatność testowa jest włączona: zamówienie da się „opłacić” bez pieniędzy. Wyłącz ją, zanim wpuścisz klientów.',
    wskazowka:
      'usuń linię PLATNOSCI_TESTOWE=1 z pliku .env. Sam PLATNOSCI_TESTOWE_SEKRET bez tej flagi niczego nie włącza, a w trybie produkcyjnym flaga zatrzymuje start sklepu.',
    opisGotowe: 'Płatność testowa jest wyłączona.',
  })
}

export async function zbudujListeKontrolna(
  payload: Payload,
  idAdministratora: IdDokumentu,
): Promise<ListaKontrolna> {
  const [ustawienia, hasloZInstalacji, pokazowe] = await Promise.all([
    payload.findGlobal({ slug: 'ustawienia-sklepu', depth: 0, overrideAccess: true }),
    czyHasloZInstalacji(payload, idAdministratora),
    ileProduktowPokazowych(payload),
  ])
  const env: Srodowisko = process.env
  const przelew = ustawienia.platnosci
  const sprzedawca = ustawienia.sprzedawca
  const produkcja = env.NODE_ENV === 'production'
  const sprzedawcaPrzykladowy = await czySprzedawcaPrzykladowy(sprzedawca)
  const email = await stanEmaila(ustawienia.email)

  const punkty: PunktListy[] = [
    punkt(czyDanePrzelewuKompletne(przelew), {
      klucz: 'przelew',
      tytul: 'Dane do przelewu',
      opis: 'Bez odbiorcy z numerem rachunku albo telefonu do BLIK sklep nie pokazuje klientom płatności przelewem. Jeśli nie ma też płatności online, sklep nie przyjmuje zamówień.',
      opisGotowe: 'Klient, który wybierze przelew, dostaje dane do wpłaty po złożeniu zamówienia.',
      adres: USTAWIENIA,
      etykietaAdresu: 'Otwórz ustawienia, zakładka Płatności',
    }),
    punktSprzedawcy(sprzedawca, sprzedawcaPrzykladowy, email),
    punktDokumentow(ustawienia.zwroty?.obowiazujeOd),
    punkt(!hasloZInstalacji, {
      klucz: 'haslo',
      tytul: 'Zmień hasło z instalacji',
      tytulGotowe: 'Własne hasło administratora',
      opis: 'To konto nadal loguje się hasłem ustawionym przy instalacji sklepu. Zmień je na własne, którego nie ma w żadnym pliku.',
      wskazowka:
        'hasło z instalacji leży w SEED_ADMIN_PASSWORD albo ADMIN_HASLO w pliku .env; po zmianie usuń tę zmienną.',
      opisGotowe: 'Twoje konto nie używa hasła z instalacji.',
      adres: '/admin/account',
      etykietaAdresu: 'Zmień hasło na stronie konta',
    }),
    punkt(Boolean(tekst(env.SMTP_HOST)), {
      klucz: 'poczta',
      tytul: 'Wysyłka e-maili',
      opis: 'Sklep nie wysyła teraz żadnych e-maili: klienci nie dostają potwierdzeń zamówień, płatności ani wysyłki, a wiadomości trafiają tylko do dziennika serwera. Podłącz skrzynkę, z której sklep ma wysyłać pocztę, i uruchom sklep ponownie.',
      wskazowka: 'SMTP_HOST i pozostałe pola SMTP_ w pliku .env.',
      opisGotowe: 'Sklep wysyła klientom potwierdzenia zamówień, płatności i wysyłki.',
    }),
    punktAdresu(env, produkcja),
    punktProxy(env, produkcja),
    punkt(pokazowe === 0, {
      klucz: 'pokazowe',
      tytul: 'Produkty pokazowe',
      opis: `W sklepie ${pokazowe === 1 ? 'jest nadal 1 produkt pokazowy' : `nadal są produkty pokazowe (${pokazowe})`} z szablonu. Podmień je na własne albo usuń, zanim wpuścisz klientów.`,
      opisGotowe: 'W sklepie nie ma już produktów pokazowych z szablonu.',
      adres: '/admin/collections/products',
      etykietaAdresu: 'Otwórz listę produktów',
    }),
    punktSekretu(env),
    punktPlatnosciTestowej(),
    punktStripe(env, produkcja),
    {
      klucz: 'administratorzy',
      tytul: 'Konta administratorów',
      opis: 'Kolejnego administratora dodasz w panelu (Klienci, pole Uprawnienia). Rejestracja na stronie sklepu zawsze tworzy konto klienta.',
      wskazowka: 'na serwerze także poleceniem pnpm admin:utworz.',
      stan: 'informacja',
    },
  ]

  return { punkty, doZrobienia: punkty.filter((p) => p.stan === 'do-zrobienia').length }
}
