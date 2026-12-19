import { pl } from '@payloadcms/translations/languages/pl'
import {
  BoldFeature,
  EXPERIMENTAL_TableFeature,
  IndentFeature,
  ItalicFeature,
  LinkFeature,
  OrderedListFeature,
  UnderlineFeature,
  UnorderedListFeature,
  lexicalEditor,
} from '@payloadcms/richtext-lexical'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'

import { Categories } from '@/collections/Categories'
import { Dostawy } from '@/collections/Dostawy'
import { Modele3D } from '@/collections/Modele3D'
import { Opinie } from '@/collections/Opinie'
import { Pytania } from '@/collections/Pytania'
import { SprawyPlatnosci } from '@/collections/SprawyPlatnosci'
import { ZapytaniaODruk } from '@/collections/ZapytaniaODruk'
import { endpointyDrukuZPliku } from '@/lib/drukZPliku/endpoint'
import { UstawieniaSklepu } from '@/globals/UstawieniaSklepu'
import { Media } from '@/collections/Media'
import { Users } from '@/collections/Users'
import { adapterBazySqlite } from '@/lib/baza/sqlite'
import { adapterPoczty } from '@/lib/poczta/adapter'
import { endpointZamowienia } from '@/lib/zamowienie/endpoint'
import { endpointOpinii } from '@/lib/opinie/endpoint'
import { endpointyPlatnosci } from '@/platnosci/bramkaTestowa'
import { endpointWebhooka } from '@/platnosci/webhook'
import { MAKS_GLB_BAJTY } from '@/lib/bezpieczenstwo/pliki'
import { adresSklepu, wymagajBezpiecznegoSrodowiska } from '@/lib/bezpieczenstwo/srodowisko.mjs'
import { endpointyPanelu } from '@/panel/endpointy'
import { bezZakladkiApi } from '@/panel/bezZakladkiApi'
import { limityDanych, MAKS_GLEBOKOSC } from '@/lib/bezpieczenstwo/limityDanych'
import { wersjeTylkoDlaAdministratora } from '@/lib/bezpieczenstwo/wersje'
import { kwotyTylkoLiczba } from '@/panel/kwota/serwer'
import { kolejnoscMenu } from '@/panel/kolejnoscMenu'
import { FORMAT_DATY_Z_GODZINA, datyPoPolsku } from '@/panel/daty'
import { TLUMACZENIA_PANELU } from '@/panel/tlumaczenia'
import { tlumaczeniaPoWtyczkach } from '@/panel/tlumaczeniaPoWtyczkach'
import { plugins } from './plugins'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

// Bez sekretu Payload podpisywałby sesje pustym kluczem — przerywamy start z czytelnym komunikatem.
const SEKRET = process.env.PAYLOAD_SECRET?.trim() ?? ''
if (!SEKRET) {
  throw new Error(
    'Brak PAYLOAD_SECRET w pliku .env. Skopiuj .env.example do .env i wpisz losowy ciąg (min. 32 znaki), wygenerowany np. poleceniem: ' +
      "node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"",
  )
}
// W produkcji: sekret ≥ 32 znaki, adres https, bez dostawcy testowego (src/lib/bezpieczenstwo/srodowisko.mjs).
wymagajBezpiecznegoSrodowiska()

// Adres sklepu: jedyne źródło dozwolone dla CORS i CSRF (ciasteczko sesji z innej domeny nie zaloguje).
const ADRES_SKLEPU = adresSklepu()
const MAKS_POLE_MULTIPART = 1024 * 1024

export default buildConfig({
  admin: {
    components: {
      // Komunikat nad formularzem logowania do panelu.
      beforeLogin: ['@/panel/wyglad/PrzedLogowaniem#PrzedLogowaniem'],
      // Nazwa i logo sklepu z ustawień: ekran logowania i róg menu.
      graphics: {
        Logo: '@/panel/wyglad/Znak#LogoPanelu',
        Icon: '@/panel/wyglad/Znak#IkonaPanelu',
      },
      // Ostrzeżenia dla administratora: hasło z instalacji, sklep za proxy bez ZAUFANE_PROXY.
      header: ['@/panel/bezpieczenstwo/OstrzezenieHasla#OstrzezenieHasla'],
      // Akcent sklepu jako zmienne CSS panelu; menu rozwinięte na szerokim ekranie (także 1440 px).
      providers: [
        '@/panel/wyglad/BarwySklepu#BarwySklepu',
        '@/panel/wyglad/MenuRozwiniete#MenuRozwiniete',
        // Teksty składane w kodzie Payload: podpowiedź wyszukiwarki, „Wszystkie …”, opis pliku.
        '@/panel/wyglad/PoprawkiTekstow#PoprawkiTekstow',
      ],
      views: {
        // Pulpit „Dziś” zamiast listy kolekcji.
        dashboard: { Component: '@/panel/pulpit/Pulpit#Pulpit' },
        // Rachunek do druku dla zamówienia (bez menu panelu; dostęp sprawdza sam widok).
        rachunek: { Component: '@/panel/rachunek/Rachunek#Rachunek', path: '/rachunek/:id' },
      },
    },
    // Daty bez formatu przy polu (np. „Ostatnio zmodyfikowany”); pola dat formatuje `datyPoPolsku`.
    dateFormat: FORMAT_DATY_Z_GODZINA,
    // Jeden jasny wygląd: przy „all” ekran logowania szedł za ciemnym motywem systemu, a panel
    // po zalogowaniu za zapisanym wyborem — sprzedawca widział dwa różne panele.
    theme: 'light',
    meta: {
      titleSuffix: ' — panel sklepu',
    },
    user: Users.slug,
  },
  collections: [
    Users,
    Categories,
    Media,
    Modele3D,
    Dostawy,
    Pytania,
    Opinie,
    ZapytaniaODruk,
    SprawyPlatnosci,
  ],
  // Plik bazy leży w katalogu dane/ i nie trafia do repozytorium (.gitignore). Tryb WAL i czekanie
  // do 5 s na zajętą bazę: src/lib/baza/sqlite.ts.
  // Schemat bazy zmieniają wyłącznie migracje z src/migrations (`pnpm aktualizuj`), także w `next dev`:
  // bez `push` Payload nie dopasowuje bazy sam przy połączeniu (docs/WDROZENIE.md, „Aktualizacja sklepu”).
  db: adapterBazySqlite(process.env.DATABASE_URL || 'file:./dane/sklep.db', {
    push: false,
    migrationDir: path.resolve(dirname, 'migrations'),
  }),
  editor: lexicalEditor({
    features: () => {
      return [
        UnderlineFeature(),
        BoldFeature(),
        ItalicFeature(),
        OrderedListFeature(),
        UnorderedListFeature(),
        LinkFeature({
          // Odnośnik wewnętrzny tylko do produktu (witryna pokazuje opis jako czysty tekst).
          enabledCollections: ['products'],
          fields: ({ defaultFields }) => {
            const defaultFieldsWithoutUrl = defaultFields.filter((field) => {
              if ('name' in field && field.name === 'url') return false
              return true
            })

            return [
              ...defaultFieldsWithoutUrl,
              {
                name: 'url',
                type: 'text',
                admin: {
                  condition: ({ linkType }) => linkType !== 'internal',
                },
                label: ({ t }) => t('fields:enterURL'),
                required: true,
              },
            ]
          },
        }),
        IndentFeature(),
        EXPERIMENTAL_TableFeature(),
      ]
    },
  }),
  cors: [ADRES_SKLEPU],
  csrf: [ADRES_SKLEPU],
  email: adapterPoczty(),
  endpoints: [
    endpointZamowienia,
    endpointWebhooka,
    ...endpointyPlatnosci,
    ...endpointyPanelu,
    endpointOpinii,
    ...endpointyDrukuZPliku,
  ],
  globals: [UstawieniaSklepu],
  // Nikt w projekcie nie używa GraphQL (panel i witryna: REST + akcje serwerowe) — mniej powierzchni ataku.
  graphQL: { disable: true },
  i18n: {
    fallbackLanguage: 'pl',
    supportedLanguages: { pl },
    translations: TLUMACZENIA_PANELU,
  },
  // Ostatnie wtyczki działają na kolekcjach dodanych przez pozostałe: bez zakładki „API” na ekranach
  // dokumentów i kolejność pozycji w menu panelu.
  // Na końcu: limit stron REST, długości pól kont i adresów, liczba adresów (src/lib/bezpieczenstwo/limityDanych.ts)
  // oraz historia wersji i szkice tylko dla administratora (src/lib/bezpieczenstwo/wersje.ts) i kwoty
  // w groszach tylko jako liczba we wszystkich kolekcjach i globalach (src/panel/kwota/serwer.ts)
  // i polski format każdego pola daty (src/panel/daty.ts), a na samym końcu poprawki tłumaczeń,
  // które wtyczka sklepu nadpisuje (src/panel/tlumaczeniaPoWtyczkach.ts).
  plugins: [
    ...plugins,
    bezZakladkiApi,
    kolejnoscMenu,
    limityDanych,
    wersjeTylkoDlaAdministratora,
    kwotyTylkoLiczba,
    datyPoPolsku,
    tlumaczeniaPoWtyczkach,
  ],
  // Głębokość populacji relacji dla KAŻDEGO zapytania (także Local API; kod sklepu używa najwyżej 2).
  maxDepth: MAKS_GLEBOKOSC,
  secret: SEKRET,
  // Bez `serverURL`: z nim Payload zapisuje adresy plików jako bezwzględne, a komponenty witryny
  // doklejają adres sklepu drugi raz (zepsute obrazki). Adresy w e-mailach bierze getServerSideURL().
  // Limity parsera multipart (busboy w pamięci) dla KAŻDEGO multipart w /api — także zapisu dokumentu
  // z panelu (`_payload`). Działają przy domyślnym `memHandler` (payload/dist/uploads/fetchAPI-multipart).
  // Multipart na kolekcje plików dociera tu tylko od administratora (src/lib/bezpieczenstwo/przesylanie.ts),
  // na pozostałe trasy — po limicie ciała w proxy (src/proxy.ts).
  upload: {
    limits: {
      // Największy dopuszczalny plik (model GLB); kolekcje mają własne, niższe progi (pliki.ts).
      fileSize: MAKS_GLB_BAJTY,
      // Panel wysyła jeden plik i pole `_payload` (czasem `file` jako tekst) — reszta to nadmiar.
      files: 1,
      fields: 4,
      // Pole `_payload` (JSON całego dokumentu) do 1 MB — na tym opiera się próg w limitCiala.ts.
      fieldSize: MAKS_POLE_MULTIPART,
    },
    // Całe żądanie: największy plik + 1 MB na pola i narzut multipart (domyślnie Payload: 50 MB).
    requestSizeLimit: MAKS_GLB_BAJTY + MAKS_POLE_MULTIPART,
    // Przerwanie, gdy porcje pliku przestają przychodzić (domyślnie 60 s od ostatniej porcji).
    uploadTimeout: 20_000,
  },
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  // Sharp is now an optional dependency -
  // if you want to resize images, crop, set focal point, etc.
  // make sure to install it and pass it to the config.
  // sharp,
})
