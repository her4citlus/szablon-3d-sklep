import path from 'node:path'

import type { Payload } from 'payload'

import { sciezkaPlikuBazy } from './kopiaBazy'
import { PrzyciskKopii } from './PrzyciskKopii'

/** Ścieżka względem katalogu sklepu, z ukośnikami „/”. */
const wzgledna = (sciezka: string): string =>
  path.relative(process.cwd(), sciezka).split(path.sep).join('/')

/** Katalogi wgranych plików (zdjęcia, modele 3D) z konfiguracji kolekcji, względem katalogu sklepu. */
function katalogiPlikow(payload: Payload): string[] {
  return payload.config.collections
    .map((kolekcja) => (kolekcja.upload ? kolekcja.upload.staticDir : undefined))
    .filter((katalog): katalog is string => typeof katalog === 'string' && katalog.length > 0)
    .map(wzgledna)
}

/**
 * Sekcja „Kopia zapasowa” na pulpicie: przycisk pobrania kopii bazy i krótki opis, co w niej jest,
 * czego nie ma i jak ją odtworzyć. Spójnie z `docs/WDROZENIE.md`, część „Kopie zapasowe”.
 */
export function KopiaZapasowa({ payload }: { payload: Payload }) {
  const katalogi = katalogiPlikow(payload)
  const sciezka = sciezkaPlikuBazy()
  const plikBazy = sciezka ? wzgledna(sciezka) : 'dane/sklep.db'
  return (
    <section className="sklep-pulpit__sekcja sklep-kopia" aria-labelledby="pulpit-kopia">
      <h2 id="pulpit-kopia">Kopia zapasowa</h2>
      <PrzyciskKopii />
      <ul className="sklep-kopia__opis">
        <li>
          <strong>Co jest w kopii:</strong> cała baza sklepu — zamówienia, produkty, ustawienia i
          konta klientów (dane osobowe i skróty haseł). Trzymaj plik bezpiecznie, nie wysyłaj go
          nikomu.
        </li>
        <li>
          <strong>Czego nie ma:</strong> wgranych zdjęć i modeli 3D
          {katalogi.length > 0 && (
            <>
              {' '}
              (katalogi{' '}
              {katalogi.map((k, i) => (
                <span key={k}>
                  {i > 0 && ', '}
                  <code>{k}</code>
                </span>
              ))}
              )
            </>
          )}
          . Pełną kopię z plikami robi polecenie <code>corepack pnpm backup</code> na serwerze.
        </li>
        <li>
          <strong>Jak odtworzyć:</strong> zatrzymaj sklep, zmień nazwę obecnego pliku bazy (
          <code>{plikBazy}</code>), w jego miejsce wgraj pobrany plik pod tą samą nazwą i uruchom
          sklep. Opis kopii i odtwarzania: plik <code>docs/WDROZENIE.md</code>, część „Kopie
          zapasowe”.
        </li>
      </ul>
    </section>
  )
}
