import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'

import { SCIEZKA_BAZY_TESTOWEJ } from './tests/helpers/sciezkaBazyTestowej'

export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    include: ['tests/int/**/*.int.spec.ts'],
    // Testy pracują na kopii bazy (tests/helpers/bazaTestowa.ts), nie na dane/sklep.db.
    globalSetup: ['./tests/helpers/bazaTestowa.ts'],
    env: {
      DATABASE_URL: `file:${SCIEZKA_BAZY_TESTOWEJ.replace(/\\/g, '/')}`,
      // Dostawca płatności `testowy` wymaga jawnej flagi (i NODE_ENV=test, które ustawia vitest).
      PLATNOSCI_TESTOWE: '1',
      // Testy symulują sklep za jednym reverse proxy (adres klienta z X-Forwarded-For), żeby różne
      // „adresy” miały osobne liczniki. Tryb domyślny (0, adres połączenia) sprawdzają osobne testy.
      ZAUFANE_PROXY: '1',
    },
    // Jedna baza SQLite dla wszystkich plików: pliki po kolei, bez równoległych zapisów i migracji.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
})
