#!/usr/bin/env node
/**
 * Kopia zapasowa sklepu: baza SQLite + przesłane pliki (zdjęcia, modele 3D, pliki klientów z zapytań
 * o druk) w jednym archiwum.
 *
 *   pnpm backup                          — tworzy kopie/kopia-RRRR-MM-DD_GGMMSS.tar.gz
 *   pnpm backup -- --odtworz <plik>      — odtwarza bazę i pliki z archiwum (zatrzymaj sklep!)
 *
 * Bazę kopiujemy poleceniem SQLite `VACUUM INTO` — daje spójny obraz nawet wtedy, gdy sklep działa
 * i coś zapisuje (zwykłe skopiowanie pliku .db w trakcie zapisu może dać uszkodzoną kopię).
 * Archiwum to zwykły .tar.gz — da się je też otworzyć 7-Zipem albo `tar -xzf`.
 *
 * Odtwarzanie: obecna baza zostaje przemianowana na `<nazwa>.przed-odtworzeniem-<data>`, pliki
 * z archiwum nadpisują pliki o tych samych nazwach w public/media, public/modele3d
 * i dane/zapytania-o-druk (innych nie usuwa). Archiwum może zawierać tylko ścieżki baza/… i ścieżki
 * z KATALOGI_PLIKOW.
 *
 * Funkcje są eksportowane dla testu (narzedzia/testy/kopia-zapasowa.test.mjs); `main` działa tylko
 * przy uruchomieniu pliku wprost.
 */
import { createReadStream, createWriteStream } from 'node:fs'
import fs from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'

const KATALOG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// dane/zapytania-o-druk: pliki STL/3MF od klientów (src/lib/drukZPliku/plik.ts) — dane osobowe,
// bez nich zapytania odtworzone z bazy nie dałyby się wycenić.
export const KATALOGI_PLIKOW = ['public/media', 'public/modele3d', 'dane/zapytania-o-druk']
const NAZWA_BAZY_W_ARCHIWUM = 'baza/sklep.db'
const BLOK = 512

function wczytajSrodowisko() {
  const wymagajZNext = createRequire(createRequire(import.meta.url).resolve('next/package.json'))
  const { loadEnvConfig } = wymagajZNext('@next/env')
  loadEnvConfig(KATALOG, false, { info: () => {}, error: (...a) => console.error(...a) })
}

function sciezkaBazy(katalog = KATALOG) {
  const url = process.env.DATABASE_URL || 'file:./dane/sklep.db'
  if (!url.startsWith('file:')) {
    throw new Error(
      `DATABASE_URL nie wskazuje pliku (${url.split(':')[0]}:…) — tej bazy narzędzie nie kopiuje.`,
    )
  }
  const sciezka = url.slice('file:'.length).replace(/^\/\/(?=[A-Za-z]:|\/)/, '')
  return path.resolve(katalog, sciezka)
}

/** Czas lokalny serwera: RRRR-MM-DD_GGMMSS. */
const znacznikCzasu = () => {
  const t = new Date()
  const d = (n) => String(n).padStart(2, '0')
  return `${t.getFullYear()}-${d(t.getMonth() + 1)}-${d(t.getDate())}_${d(t.getHours())}${d(t.getMinutes())}${d(t.getSeconds())}`
}

/** Czekanie na zajętą bazę — jak w sklepie (src/lib/baza/sqlite.ts). */
const CZEKANIE_NA_BLOKADE_MS = 5000

/**
 * Baza sklepu pracuje w trybie WAL: `VACUUM INTO` z osobnego połączenia widzi wszystkie zatwierdzone
 * zapisy (także te jeszcze w pliku `-wal`) i nie blokuje sklepu. Kopia wychodzi jako zwykły,
 * samodzielny plik .db (bez `-wal`).
 */
async function migawkaBazy(zrodlo, cel) {
  const { DatabaseSync } = await import('node:sqlite')
  const baza = new DatabaseSync(zrodlo, { readOnly: true, timeout: CZEKANIE_NA_BLOKADE_MS })
  try {
    baza.prepare('VACUUM INTO ?').run(cel)
  } finally {
    baza.close()
  }
}

async function sprawdzSpojnosc(plik) {
  const { DatabaseSync } = await import('node:sqlite')
  const baza = new DatabaseSync(plik, { readOnly: true })
  try {
    const wynik = baza.prepare('PRAGMA integrity_check').get()
    if (wynik?.integrity_check !== 'ok')
      throw new Error('Baza w archiwum jest uszkodzona — przerwano odtwarzanie.')
  } finally {
    baza.close()
  }
}

// --- zapis tar (ustar) ---------------------------------------------------------------------------

function poleOsemkowe(bufor, offset, dlugosc, wartosc) {
  bufor.write(wartosc.toString(8).padStart(dlugosc - 1, '0') + '\0', offset, dlugosc, 'ascii')
}

function naglowekTar(nazwa, rozmiar, mtime) {
  const naglowek = Buffer.alloc(BLOK)
  let imie = nazwa
  let przedrostek = ''
  if (Buffer.byteLength(imie) > 100) {
    const ciecie = nazwa.lastIndexOf('/', 155)
    przedrostek = nazwa.slice(0, ciecie)
    imie = nazwa.slice(ciecie + 1)
    if (ciecie <= 0 || Buffer.byteLength(imie) > 100 || Buffer.byteLength(przedrostek) > 155) {
      throw new Error(`Za długa ścieżka pliku do archiwum: ${nazwa}`)
    }
  }
  naglowek.write(imie, 0, 100, 'utf8')
  poleOsemkowe(naglowek, 100, 8, 0o644)
  poleOsemkowe(naglowek, 108, 8, 0)
  poleOsemkowe(naglowek, 116, 8, 0)
  poleOsemkowe(naglowek, 124, 12, rozmiar)
  poleOsemkowe(naglowek, 136, 12, Math.floor(mtime / 1000))
  naglowek.fill(' ', 148, 156)
  naglowek.write('0', 156, 1, 'ascii')
  naglowek.write('ustar\0', 257, 6, 'ascii')
  naglowek.write('00', 263, 2, 'ascii')
  naglowek.write(przedrostek, 345, 155, 'utf8')
  let suma = 0
  for (const b of naglowek) suma += b
  naglowek.write(suma.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii')
  return naglowek
}

async function* plikiWKatalogu(katalog) {
  let wpisy
  try {
    wpisy = await fs.readdir(katalog, { withFileTypes: true })
  } catch (e) {
    if (e.code === 'ENOENT') return
    throw e
  }
  for (const wpis of wpisy) {
    const pelna = path.join(katalog, wpis.name)
    if (wpis.isDirectory()) yield* plikiWKatalogu(pelna)
    else if (wpis.isFile()) yield pelna
  }
}

async function* strumienTar(pliki) {
  for (const { zrodlo, nazwa } of pliki) {
    const info = await fs.stat(zrodlo)
    yield naglowekTar(nazwa, info.size, info.mtimeMs)
    for await (const kawalek of createReadStream(zrodlo)) yield kawalek
    const reszta = info.size % BLOK
    if (reszta) yield Buffer.alloc(BLOK - reszta)
  }
  yield Buffer.alloc(BLOK * 2)
}

export async function utworzKopie({ katalog: KORZEN = KATALOG } = {}) {
  const baza = sciezkaBazy(KORZEN)
  await fs.access(baza).catch(() => {
    throw new Error(`Nie ma pliku bazy: ${path.relative(KORZEN, baza)}`)
  })
  const tymczasowy = await fs.mkdtemp(path.join(os.tmpdir(), 'sklep-kopia-'))
  const migawka = path.join(tymczasowy, 'sklep.db')
  try {
    await migawkaBazy(baza, migawka)
    const pliki = [{ zrodlo: migawka, nazwa: NAZWA_BAZY_W_ARCHIWUM }]
    for (const katalog of KATALOGI_PLIKOW) {
      for await (const plik of plikiWKatalogu(path.join(KORZEN, katalog))) {
        pliki.push({ zrodlo: plik, nazwa: path.relative(KORZEN, plik).split(path.sep).join('/') })
      }
    }
    const katalogKopii = path.join(KORZEN, 'kopie')
    // Kopie zawierają dane klientów i hasze haseł — dostęp tylko dla właściciela (na Linuksie).
    await fs.mkdir(katalogKopii, { recursive: true, mode: 0o700 })
    const cel = path.join(katalogKopii, `kopia-${znacznikCzasu()}.tar.gz`)
    await pipeline(
      Readable.from(strumienTar(pliki)),
      zlib.createGzip(),
      createWriteStream(cel, { flags: 'wx', mode: 0o600 }),
    )
    const { size } = await fs.stat(cel)
    console.log(
      `Kopia gotowa: ${path.relative(KORZEN, cel)} (${(size / 1024 / 1024).toFixed(1)} MB, plików: ${pliki.length}).`,
    )
    console.log('Przechowuj kopie także poza serwerem (inny dysk, chmura).')
    return cel
  } finally {
    await fs.rm(tymczasowy, { recursive: true, force: true })
  }
}

// --- odczyt tar ----------------------------------------------------------------------------------

function czytajOsemkowe(bufor, offset, dlugosc) {
  const tekst = bufor
    .toString('ascii', offset, offset + dlugosc)
    .replace(/\0.*$/, '')
    .trim()
  return tekst ? parseInt(tekst, 8) : 0
}

const czytajTekst = (bufor, offset, dlugosc) =>
  bufor.toString('utf8', offset, offset + dlugosc).replace(/\0.*$/s, '')

/** Bezpieczny cel dla ścieżki z archiwum albo null (ścieżka spoza dozwolonych katalogów). */
export function celDlaWpisu(nazwa, sciezkaDoBazy, korzenSklepu = KATALOG) {
  if (nazwa === NAZWA_BAZY_W_ARCHIWUM) return sciezkaDoBazy
  if (
    /[\\:<>|?*"\0]/.test(nazwa) ||
    nazwa.split('/').some((c) => c === '..' || c === '.' || c === '')
  )
    return null
  const katalog = KATALOGI_PLIKOW.find((k) => nazwa.startsWith(`${k}/`))
  if (!katalog) return null
  const cel = path.resolve(korzenSklepu, nazwa)
  const korzen = path.resolve(korzenSklepu, katalog) + path.sep
  return cel.startsWith(korzen) ? cel : null
}

export async function odtworz(archiwum, { katalog: KORZEN = KATALOG } = {}) {
  const baza = sciezkaBazy(KORZEN)
  const tymczasowaBaza = `${baza}.odtwarzanie-${process.pid}`
  let bufor = Buffer.alloc(0)
  let biezacy = null // { cel, pozostalo, dopelnienie, uchwyt }
  let bazaWArchiwum = false
  let plikow = 0
  let pominiete = 0

  const strumien = createReadStream(path.resolve(archiwum)).pipe(zlib.createGunzip())
  try {
    for await (const kawalek of strumien) {
      bufor = Buffer.concat([bufor, kawalek])
      while (true) {
        if (biezacy) {
          if (biezacy.pozostalo > 0) {
            if (bufor.length === 0) break
            const porcja = bufor.subarray(0, Math.min(bufor.length, biezacy.pozostalo))
            if (biezacy.uchwyt) await biezacy.uchwyt.write(porcja)
            biezacy.pozostalo -= porcja.length
            bufor = bufor.subarray(porcja.length)
            continue
          }
          if (bufor.length < biezacy.dopelnienie) break
          bufor = bufor.subarray(biezacy.dopelnienie)
          if (biezacy.uchwyt) await biezacy.uchwyt.close()
          biezacy = null
          continue
        }
        if (bufor.length < BLOK) break
        const naglowek = bufor.subarray(0, BLOK)
        bufor = bufor.subarray(BLOK)
        if (naglowek.every((b) => b === 0)) continue
        const typ = String.fromCharCode(naglowek[156] || 0x30)
        const przedrostek = czytajTekst(naglowek, 345, 155)
        const nazwa = (przedrostek ? `${przedrostek}/` : '') + czytajTekst(naglowek, 0, 100)
        const rozmiar = czytajOsemkowe(naglowek, 124, 12)
        const dopelnienie = (BLOK - (rozmiar % BLOK)) % BLOK
        let uchwyt = null
        if (typ === '0') {
          const cel = celDlaWpisu(nazwa, baza, KORZEN)
          if (cel) {
            const docelowy = cel === baza ? tymczasowaBaza : cel
            await fs.mkdir(path.dirname(docelowy), { recursive: true })
            uchwyt = await fs.open(docelowy, 'w')
            if (cel === baza) bazaWArchiwum = true
            else plikow++
          } else {
            pominiete++
            console.warn(`Pominięto wpis spoza dozwolonych katalogów: ${nazwa}`)
          }
        }
        biezacy = { pozostalo: rozmiar, dopelnienie, uchwyt }
      }
    }
    if (biezacy && biezacy.pozostalo > 0)
      throw new Error('Archiwum jest ucięte — przerwano odtwarzanie.')
    if (biezacy?.uchwyt) await biezacy.uchwyt.close()
    biezacy = null
    if (!bazaWArchiwum) throw new Error(`W archiwum nie ma bazy (${NAZWA_BAZY_W_ARCHIWUM}).`)
    await sprawdzSpojnosc(tymczasowaBaza)
    const zapas = `${baza}.przed-odtworzeniem-${znacznikCzasu()}`
    // Plik `-wal` może trzymać ostatnie zapisy (sklep zatrzymany awaryjnie): przenosimy go razem
    // z poprzednią bazą, żeby zapas był kompletny, a nowa baza nie dostała cudzego dziennika.
    for (const dodatek of ['', '-wal', '-shm']) {
      await fs.rename(`${baza}${dodatek}`, `${zapas}${dodatek}`).catch((e) => {
        if (e.code !== 'ENOENT') throw e
      })
    }
    await fs.rename(tymczasowaBaza, baza)
    console.log(
      `Odtworzono bazę ${path.relative(KORZEN, baza)} i ${plikow} plików${pominiete ? ` (pominięto ${pominiete})` : ''}.`,
    )
    console.log(
      `Poprzednia baza: ${path.relative(KORZEN, zapas)} (usuń, gdy sklep działa poprawnie).`,
    )
  } catch (e) {
    if (biezacy?.uchwyt) await biezacy.uchwyt.close().catch(() => {})
    await fs.rm(tymczasowaBaza, { force: true })
    throw e
  }
}

async function main() {
  wczytajSrodowisko()
  const argumenty = process.argv.slice(2).filter((a) => a !== '--')
  const i = argumenty.indexOf('--odtworz')
  if (i === -1) return utworzKopie()
  const plik = argumenty[i + 1]
  if (!plik) throw new Error('Podaj plik kopii: pnpm backup -- --odtworz kopie/kopia-….tar.gz')
  return odtworz(plik)
}

// Porównanie ścieżek bez względu na wielkość liter na Windowsie (C: i c: to ten sam dysk).
const porownywalna = (sciezka) =>
  process.platform === 'win32' ? path.resolve(sciezka).toLowerCase() : path.resolve(sciezka)
const uruchomionyWprost =
  Boolean(process.argv[1]) &&
  porownywalna(process.argv[1]) === porownywalna(fileURLToPath(import.meta.url))

if (uruchomionyWprost) {
  main().catch((e) => {
    console.error(`Błąd: ${e instanceof Error ? e.message : String(e)}`)
    process.exitCode = 1
  })
}
