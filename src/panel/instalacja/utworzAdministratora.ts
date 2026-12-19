/**
 * Polecenie instalacyjne: `pnpm admin:utworz`. Tworzy konto administratora sklepu.
 *
 * Skąd bierze dane:
 * - adres: `ADMIN_EMAIL` albo `SEED_ADMIN_EMAIL` z `.env`; gdy brak — pyta w terminalu;
 * - hasło: `ADMIN_HASLO` albo `SEED_ADMIN_PASSWORD` z `.env`; gdy brak — pyta w terminalu
 *   (wpisywane znaki nie są pokazywane). Polityka haseł sklepu (`src/lib/bezpieczenstwo/hasla.ts`),
 *   dla administratora co najmniej `MIN_DLUGOSC_HASLA_ADMINISTRATORA` znaków.
 * Hasła nie wypisuje i nie zapisuje nigdzie poza bazą (jako skrót). Po pierwszym logowaniu
 * zmień je w panelu, jeśli pochodziło z pliku `.env` — panel ostrzega o obu nazwach zmiennych.
 */
import config from '@payload-config'
import { getPayload } from 'payload'
import readline from 'readline'

import { wymagajAktualnejBazy } from '@/lib/baza/migracje'
import { MIN_DLUGOSC_HASLA_ADMINISTRATORA } from '@/lib/bezpieczenstwo/hasla'
import { utworzAdministratora } from './administrator'

const zmienna = (...nazwy: string[]): string => {
  for (const nazwa of nazwy) {
    const wartosc = process.env[nazwa]
    if (wartosc?.trim()) return wartosc
  }
  return ''
}

/** Pyta w terminalu; przy `ukryj` nie pokazuje wpisywanych znaków. */
function zapytaj(pytanie: string, ukryj = false): Promise<string> {
  if (!process.stdin.isTTY) {
    return Promise.reject(
      new Error(
        'Brak danych w .env, a polecenie nie działa w terminalu, w którym da się je wpisać.',
      ),
    )
  }
  return new Promise((resolve) => {
    const interfejs = readline.createInterface({ input: process.stdin, output: process.stdout })
    const wyjscie = interfejs as unknown as { _writeToOutput: (tekst: string) => void }
    const pisz = wyjscie._writeToOutput.bind(interfejs)
    let ukrywaj = false
    wyjscie._writeToOutput = (tekst) => {
      if (!ukrywaj) pisz(tekst)
    }
    interfejs.question(pytanie, (odpowiedz) => {
      interfejs.close()
      if (ukryj) process.stdout.write('\n')
      resolve(odpowiedz)
    })
    ukrywaj = ukryj
  })
}

async function main(): Promise<number> {
  // Najpierw baza: bez aktualnej bazy nie ma sensu pytać o hasło.
  const payload = await getPayload({ config })
  await wymagajAktualnejBazy(payload)
  const email =
    zmienna('ADMIN_EMAIL', 'SEED_ADMIN_EMAIL') || (await zapytaj('Adres e-mail administratora: '))
  const haslo =
    zmienna('ADMIN_HASLO', 'SEED_ADMIN_PASSWORD') ||
    (await zapytaj(
      `Hasło administratora (min. ${MIN_DLUGOSC_HASLA_ADMINISTRATORA} znaków, nie będzie widoczne): `,
      true,
    ))

  const wynik = await utworzAdministratora(payload, { email, haslo })
  if (!wynik.ok) {
    payload.logger.error(wynik.blad)
    return 1
  }
  const opisy = {
    utworzono: `Utworzono konto administratora ${wynik.email}. Zaloguj się w /admin.`,
    'nadano-role': `Konto ${wynik.email} już istniało — nadano mu rolę administratora. Hasło bez zmian.`,
    'bez-zmian': `Konto ${wynik.email} już jest administratorem. Nic nie zmieniono.`,
  } as const
  payload.logger.info(opisy[wynik.akcja])
  return 0
}

try {
  process.exit(await main())
} catch (blad) {
  console.error(
    'Nie udało się utworzyć administratora:',
    blad instanceof Error ? blad.message : blad,
  )
  process.exit(1)
}
