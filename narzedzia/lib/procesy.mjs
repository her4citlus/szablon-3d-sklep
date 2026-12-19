// Uruchamianie poleceń i własnego serwera dla narzedzia/bramki.mjs.
// Serwer zatrzymujemy wyłącznie po PID procesu, który sami uruchomiliśmy (z całym drzewem potomków).
import { spawn, spawnSync } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import net from 'node:net'

const NA_WINDOWS = process.platform === 'win32'
const OGON_ZNAKOW = 20_000

/**
 * Uruchamia polecenie powłoki, zapisuje pełne wyjście do pliku logu i zwraca kod wyjścia oraz ogon wyjścia.
 * @returns {Promise<{ kod: number, ogon: string }>}
 */
export function uruchomPolecenie(polecenie, { cwd, env = {}, plikLogu, limitMs = 30 * 60_000 }) {
  return new Promise((resolve) => {
    const log = createWriteStream(plikLogu, { flags: 'a' })
    log.write(`\n$ ${polecenie}\n`)
    let ogon = ''
    const proces = spawn(polecenie, {
      cwd,
      shell: true,
      env: { ...process.env, ...env, FORCE_COLOR: '0' },
    })
    const dopisz = (dane) => {
      log.write(dane)
      ogon = (ogon + dane.toString()).slice(-OGON_ZNAKOW)
    }
    proces.stdout.on('data', dopisz)
    proces.stderr.on('data', dopisz)
    const zegar = setTimeout(() => {
      dopisz(`\n[bramki] przekroczony limit ${Math.round(limitMs / 1000)} s, zatrzymuję\n`)
      zatrzymajDrzewo(proces.pid)
    }, limitMs)
    proces.on('error', (blad) => dopisz(`\n[bramki] nie udało się uruchomić: ${blad.message}\n`))
    proces.on('close', (kod) => {
      clearTimeout(zegar)
      log.end()
      resolve({ kod: kod ?? 1, ogon })
    })
  })
}

/** Zatrzymuje proces i jego potomków (tylko ten PID, który podano). */
export function zatrzymajDrzewo(pid) {
  if (!pid) return
  if (NA_WINDOWS) {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
    return
  }
  try {
    process.kill(-pid, 'SIGTERM')
  } catch {
    try {
      process.kill(pid, 'SIGTERM')
    } catch {
      // proces już nie żyje
    }
  }
}

/** true, jeśli ktoś już nasłuchuje na porcie (np. serwer uruchomiony w innym oknie). */
export function portZajety(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const gniazdo = net.createConnection({ port, host })
    gniazdo.once('connect', () => {
      gniazdo.destroy()
      resolve(true)
    })
    gniazdo.once('error', () => resolve(false))
    gniazdo.setTimeout(2000, () => {
      gniazdo.destroy()
      resolve(false)
    })
  })
}

/**
 * Startuje serwer (np. `corepack pnpm start`) i czeka, aż strona główna odpowie kodem < 500.
 * @returns {Promise<{ pid: number, zatrzymaj: () => void }>}
 */
export async function uruchomSerwer(polecenie, { cwd, env, plikLogu, url, limitStartuMs }) {
  const log = createWriteStream(plikLogu, { flags: 'a' })
  log.write(`\n$ ${polecenie}\n`)
  const proces = spawn(polecenie, {
    cwd,
    shell: true,
    detached: !NA_WINDOWS,
    env: { ...process.env, ...env, FORCE_COLOR: '0' },
  })
  let zakonczony = false
  let ogon = ''
  const dopisz = (dane) => {
    log.write(dane)
    ogon = (ogon + dane.toString()).slice(-4000)
  }
  proces.stdout.on('data', dopisz)
  proces.stderr.on('data', dopisz)
  proces.on('close', () => {
    zakonczony = true
    log.end()
  })
  const zatrzymaj = () => {
    if (!zakonczony) zatrzymajDrzewo(proces.pid)
  }

  const koniec = Date.now() + limitStartuMs
  while (Date.now() < koniec) {
    if (zakonczony) throw new Error(`serwer zakończył się przed startem: ${ostatniaLinia(ogon)}`)
    try {
      const odpowiedz = await fetch(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(30_000),
      })
      if (odpowiedz.status < 500) return { pid: proces.pid, zatrzymaj }
    } catch {
      // jeszcze nie słucha
    }
    await new Promise((r) => setTimeout(r, 2000))
  }
  zatrzymaj()
  throw new Error(
    `serwer nie odpowiedział w ${Math.round(limitStartuMs / 1000)} s: ${ostatniaLinia(ogon)}`,
  )
}

/** Ostatnia znacząca linia wyjścia (preferuje linie z błędem). */
export function ostatniaLinia(tekst, maks = 180) {
  const linie = tekst
    .replace(/\u001b\[[0-9;]*m/g, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  const zBledem = [...linie]
    .reverse()
    .find((l) => /error|błąd|failed|✖|ELIFECYCLE/i.test(l) && !/ELIFECYCLE/.test(l))
  return (zBledem ?? linie.at(-1) ?? '').slice(0, maks)
}
