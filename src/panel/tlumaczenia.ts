/**
 * Poprawki polskich tekstów panelu ponad tłumaczenia Payload i wtyczki sklepu: prostsze zdania
 * w miejscach, które sprzedawca widzi codziennie. Klucze muszą istnieć w tłumaczeniach Payload
 * (`node_modules/@payloadcms/translations/dist/languages/pl.js`) albo wtyczki
 * (`node_modules/@payloadcms/plugin-ecommerce/dist/translations/languages/pl.js`,
 * `node_modules/@payloadcms/plugin-seo/dist/translations/pl.js`).
 *
 * Wtyczka sklepu nadpisuje gałąź `plugin-ecommerce`, więc config kładzie te tłumaczenia jeszcze raz
 * na końcu listy wtyczek (`src/panel/tlumaczeniaPoWtyczkach.ts`).
 *
 * Payload wstawia nazwę kolekcji lub pola w mianowniku (`{{label}}`), więc zdania typu „Tworzenie
 * nowego {{label}}” dawały „Tworzenie nowego Plik”. Nadpisane wzory nie odmieniają nazwy:
 * „Nowy wpis: Plik”.
 */
const PAYLOAD_PL = {
  // „E-mail” z łącznikiem (zasady pisowni), jak w sklepie — oryginał pisze „Email”.
  authentication: {
    emailNotValid: 'Podany e-mail jest nieprawidłowy',
    emailOrUsername: 'E-mail lub nazwa użytkownika',
    emailSent: 'Wysłano e-mail',
    emailVerified: 'E-mail zweryfikowany.',
    forgotPasswordEmailInstructions:
      'Podaj swój e-mail. Wyślemy na niego wiadomość z instrukcją ustawienia nowego hasła.',
    verifyYourEmail: 'Zweryfikuj swój e-mail',
  },
  error: {
    missingEmail: 'Brak adresu e-mail.',
  },
  fields: {
    addLabel: 'Dodaj: {{label}}',
    addNewLabel: 'Dodaj nowy wpis: {{label}}',
    chooseLabel: 'Wybierz: {{label}}',
    newLabel: 'Nowy wpis: {{label}}',
  },
  general: {
    // Zakładka listy: „Wszystkie produkty” (było „Wszystko Produkty”; małą literę nazwy kolekcji
    // ustawia src/panel/wyglad/teksty.ts).
    all: 'Wszystkie',
    createNewLabel: 'Dodaj nowy wpis: {{label}}',
    creatingNewLabel: 'Nowy wpis: {{label}}',
    email: 'E-mail',
    emailAddress: 'Adres e-mail',
    emptyTrashLabel: 'Opróżnij kosz ({{label}})',
    // Kolumny z polem tak/nie (np. Dostawy); komórka pisze je małą literą.
    false: 'Nie',
    // Przycisk pola „Adres w sklepie” po odblokowaniu (było „Zamek”).
    lock: 'Zablokuj',
    newLabel: 'Nowy wpis: {{label}}',
    // Pusta komórka listy (np. pusty podpis zdjęcia). Oryginał pokazywał surowe „<Podpis: brak>”;
    // kolumny, w których puste pole ma znaczenie, mają własne słowo (`src/panel/komorkaPusta.ts`).
    noLabel: '—',
    noResults:
      'Brak wyników ({{label}}). Może nic jeszcze nie dodano albo nic nie pasuje do filtrów powyżej.',
    payloadSettings: 'Ustawienia panelu',
    // Polski wzór Payload nie ma {{label}}, więc w wyszukiwarce zamówień było „Szukaj według lub Numer”.
    searchBy: 'Szukaj: {{label}}',
    trash: 'Kosz',
    true: 'Tak',
  },
  validation: {
    emailAddress: 'Wprowadź poprawny adres e-mail.',
  },
  version: {
    // Pasek dokumentu i kolumna listy produktów („Status: Opublikowano”); w sklepie mówimy „stan”.
    status: 'Stan',
    // Szkice mają tylko produkty i warianty — „cofnięcie publikacji” to dla sprzedawcy ukrycie w sklepie.
    aboutToUnpublish:
      'Klienci przestaną to widzieć w sklepie. Możesz to później opublikować ponownie. Ukryć?',
    aboutToUnpublishSelection:
      'Klienci przestaną widzieć zaznaczone pozycje ({{label}}). Możesz je później opublikować ponownie. Ukryć?',
    confirmUnpublish: 'Potwierdź ukrycie w sklepie',
    noRowsFound: 'Brak: {{label}}',
    unpublish: 'Ukryj w sklepie',
    unpublishedSuccessfully: 'Ukryto w sklepie.',
    unpublishing: 'Ukrywanie…',
  },
}

export const TLUMACZENIA_PANELU = {
  pl: {
    ...PAYLOAD_PL,
    'plugin-ecommerce': {
      enableVariants: 'Produkt ma kolory lub rozmiary do wyboru',
      inventory: 'Stan magazynowy',
      productPriceDescription:
        'Cena brutto podstawowej wersji produktu. Rozmiary mogą mieć dopłatę — sklep doliczy ją sam.',
      variantOptionsCollectionDescription:
        'Kolory filamentu i rozmiary, z których składasz warianty produktów.',
      variantsCollectionDescription:
        'Warianty to połączenia koloru i rozmiaru jednego produktu. Tworzysz je na karcie produktu.',
      variantTypesCollectionDescription:
        'Dwa typy, na których opiera się sklep: kolor filamentu i rozmiar.',
      ordersCollectionDescription:
        'Zamówienia złożone w sklepie. Kliknij numer, żeby zobaczyć szczegóły i zmienić stan.',
      customerEmail: 'E-mail klienta',
    },
    // Zakładka SEO produktu: oceny tytułu i opisu (tytuł i opis są rodzaju męskiego).
    'plugin-seo': {
      almostThere: 'Prawie dobrze',
      charactersToGo: 'brakuje {{characters}} zn.',
      charactersTooMany: '{{characters}} zn. za dużo',
      checksPassing: 'Spełnione {{current}} z {{max}} zaleceń',
      missing: 'Brak',
      tooLong: 'Za długi',
      tooShort: 'Za krótki',
    },
  },
}
