import * as migration_20261214_164214_wersja_1_0_0 from './20261214_164214_wersja_1_0_0'
import * as migration_20261217_213215_sprawy_platnosci from './20261217_213215_sprawy_platnosci'

export const migrations = [
  {
    up: migration_20261214_164214_wersja_1_0_0.up,
    down: migration_20261214_164214_wersja_1_0_0.down,
    name: '20261214_164214_wersja_1_0_0',
  },
  {
    up: migration_20261217_213215_sprawy_platnosci.up,
    down: migration_20261217_213215_sprawy_platnosci.down,
    name: '20261217_213215_sprawy_platnosci',
  },
]
