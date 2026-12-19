// Czyste części `pnpm baza:aktualizuj` (src/seed/planAktualizacji.ts).
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  cytujSql,
  planStarychTabel,
  plikObokBazy,
  poleceniaBezPowtorzonychIndeksow,
  sciezkaPlikuBazy,
  tekstSql,
  znacznikCzasu,
} from '@/seed/planAktualizacji'

describe('stare tabele', () => {
  const schemat = ['products', 'users', 'payload_migrations']

  it('dzieli tabele spoza schematu na puste i z danymi, pomija wewnętrzne', () => {
    const plan = planStarychTabel(
      [
        { nazwa: 'products', wiersze: 8 },
        { nazwa: 'pages', wiersze: 0 },
        { nazwa: '_pages_v', wiersze: 0 },
        { nazwa: 'header', wiersze: 1 },
        { nazwa: 'sqlite_sequence', wiersze: 3 },
        { nazwa: '__drizzle_migrations', wiersze: 2 },
      ],
      schemat,
    )
    expect(plan.puste).toEqual(['_pages_v', 'pages'])
    expect(plan.zDanymi).toEqual([{ nazwa: 'header', wiersze: 1 }])
  })

  it('baza zgodna ze schematem nie ma starych tabel', () => {
    expect(
      planStarychTabel(
        schemat.map((nazwa) => ({ nazwa, wiersze: 1 })),
        schemat,
      ),
    ).toEqual({ puste: [], zDanymi: [] })
  })
})

describe('polecenia schematu', () => {
  it('powtórzony CREATE INDEX nie wywraca aktualizacji', () => {
    const wynik = poleceniaBezPowtorzonychIndeksow([
      'CREATE INDEX `a_idx` ON `a` (`x`);',
      'CREATE UNIQUE INDEX `b_idx` ON `b` (`y`);',
      'CREATE INDEX IF NOT EXISTS `c_idx` ON `c` (`z`);',
      'DROP TABLE `d`;',
    ])
    expect(wynik).toEqual([
      'CREATE INDEX IF NOT EXISTS `a_idx` ON `a` (`x`);',
      'CREATE UNIQUE INDEX IF NOT EXISTS `b_idx` ON `b` (`y`);',
      'CREATE INDEX IF NOT EXISTS `c_idx` ON `c` (`z`);',
      'DROP TABLE `d`;',
    ])
  })

  it('cytuje nazwy i teksty dla SQLite', () => {
    expect(cytujSql('a"b')).toBe('"a""b"')
    expect(tekstSql("C:/x/o'k.db")).toBe("'C:/x/o''k.db'")
  })
})

describe('pliki bazy', () => {
  const katalog = path.resolve('/projekt')

  it('ścieżka z DATABASE_URL', () => {
    expect(sciezkaPlikuBazy('file:./dane/sklep.db', katalog)).toBe(
      path.resolve(katalog, 'dane/sklep.db'),
    )
    expect(sciezkaPlikuBazy('file:/app/dane/sklep.db', katalog)).toBe(
      path.resolve('/app/dane/sklep.db'),
    )
    expect(sciezkaPlikuBazy('libsql://baza.example', katalog)).toBeNull()
    expect(sciezkaPlikuBazy('file::memory:', katalog)).toBeNull()
  })

  it('kopia i archiwum leżą obok bazy z czasem w nazwie', () => {
    const data = new Date(2026, 11, 14, 9, 5, 7)
    expect(znacznikCzasu(data)).toBe('20261214-090507')
    expect(plikObokBazy(path.join('dane', 'sklep.db'), 'przed-aktualizacja', data)).toBe(
      path.join('dane', 'sklep-przed-aktualizacja-20261214-090507.db'),
    )
  })
})
