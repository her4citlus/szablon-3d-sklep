// Testy `corepack pnpm backup` (narzedzia/kopia-zapasowa.mjs) na sklepie w katalogu tymczasowym:
// kopia obejmuje bazę, zdjęcia, modele 3D i pliki z zapytań o druk, a odtworzenie je przywraca.
// Uruchomienie: node --test narzedzia/testy/kopia-zapasowa.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'

import { KATALOGI_PLIKOW, celDlaWpisu, odtworz, utworzKopie } from '../kopia-zapasowa.mjs'

const PLIK_ZAPYTANIA = 'dane/zapytania-o-druk/0b6f1c2e-1a2b-4c3d-8e9f-0123456789ab.stl'
const PLIK_ZDJECIA = 'public/media/zdjecie.webp'
const PLIK_MODELU = 'public/modele3d/model.glb'

async function bazaZWierszem(sciezka, wartosc) {
  const { DatabaseSync } = await import('node:sqlite')
  const baza = new DatabaseSync(sciezka)
  try {
    baza.exec('CREATE TABLE IF NOT EXISTS proba (wartosc TEXT)')
    baza.exec('DELETE FROM proba')
    baza.prepare('INSERT INTO proba (wartosc) VALUES (?)').run(wartosc)
  } finally {
    baza.close()
  }
}

async function wartoscZBazy(sciezka) {
  const { DatabaseSync } = await import('node:sqlite')
  const baza = new DatabaseSync(sciezka, { readOnly: true })
  try {
    return baza.prepare('SELECT wartosc FROM proba').get()?.wartosc
  } finally {
    baza.close()
  }
}

async function zapisz(korzen, wzgledna, tresc) {
  const pelna = path.join(korzen, ...wzgledna.split('/'))
  await fs.mkdir(path.dirname(pelna), { recursive: true })
  await fs.writeFile(pelna, tresc)
}

const czytaj = (korzen, wzgledna) => fs.readFile(path.join(korzen, ...wzgledna.split('/')), 'utf8')

describe('kopia zapasowa (pnpm backup)', () => {
  let korzen
  let poprzedniAdresBazy

  before(async () => {
    poprzedniAdresBazy = process.env.DATABASE_URL
    process.env.DATABASE_URL = 'file:./dane/sklep.db'
    korzen = await fs.mkdtemp(path.join(os.tmpdir(), 'test-kopii-sklepu-'))
    await fs.mkdir(path.join(korzen, 'dane'), { recursive: true })
    await bazaZWierszem(path.join(korzen, 'dane', 'sklep.db'), 'przed kopią')
    await zapisz(korzen, PLIK_ZAPYTANIA, 'solid model klienta')
    await zapisz(korzen, PLIK_ZDJECIA, 'zdjęcie')
    await zapisz(korzen, PLIK_MODELU, 'model')
  })

  after(async () => {
    if (poprzedniAdresBazy === undefined) delete process.env.DATABASE_URL
    else process.env.DATABASE_URL = poprzedniAdresBazy
    await fs.rm(korzen, { recursive: true, force: true })
  })

  it('obejmuje katalog plików z zapytań o druk', () => {
    assert.ok(KATALOGI_PLIKOW.includes('dane/zapytania-o-druk'))
  })

  it('odtwarza bazę oraz pliki zdjęć, modeli i zapytań o druk', async () => {
    const archiwum = await utworzKopie({ katalog: korzen })

    await bazaZWierszem(path.join(korzen, 'dane', 'sklep.db'), 'po kopii')
    await fs.rm(path.join(korzen, ...PLIK_ZAPYTANIA.split('/')))
    await zapisz(korzen, PLIK_ZDJECIA, 'zmienione')

    await odtworz(archiwum, { katalog: korzen })

    assert.equal(await wartoscZBazy(path.join(korzen, 'dane', 'sklep.db')), 'przed kopią')
    assert.equal(await czytaj(korzen, PLIK_ZAPYTANIA), 'solid model klienta')
    assert.equal(await czytaj(korzen, PLIK_ZDJECIA), 'zdjęcie')
    assert.equal(await czytaj(korzen, PLIK_MODELU), 'model')
  })

  it('nie wpuszcza ścieżek spoza dozwolonych katalogów', () => {
    const baza = path.join(korzen, 'dane', 'sklep.db')
    assert.equal(celDlaWpisu('dane/zapytania-o-druk/../sklep.db', baza, korzen), null)
    assert.equal(celDlaWpisu('dane/sklep.db', baza, korzen), null)
    assert.equal(celDlaWpisu('.env', baza, korzen), null)
    assert.equal(
      celDlaWpisu(PLIK_ZAPYTANIA, baza, korzen),
      path.join(korzen, ...PLIK_ZAPYTANIA.split('/')),
    )
  })
})
