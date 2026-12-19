import crypto from 'crypto'
import os from 'os'
import path from 'path'

/**
 * Plik bazy używany przez testy integracyjne (kopia `dane/sklep.db`, poza repozytorium).
 * Nazwa zależy od katalogu projektu: dwie kopie repozytorium (np. osobne katalogi robocze gałęzi)
 * mogą puszczać testy jednocześnie i nie nadpisują sobie bazy.
 */
const znacznikKatalogu = crypto
  .createHash('sha256')
  .update(process.cwd().toLowerCase())
  .digest('hex')
  .slice(0, 8)

export const SCIEZKA_BAZY_TESTOWEJ = path.join(
  os.tmpdir(),
  `szablon-sklep-3d-test-${znacznikKatalogu}.db`,
)
