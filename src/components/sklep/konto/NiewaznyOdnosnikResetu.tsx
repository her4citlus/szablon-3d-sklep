import Link from 'next/link'

import { UkladWejscia } from './UkladWejscia'

/**
 * Odnośnik do nowego hasła wygasł, został już użyty albo jest błędny. Jedna strona dla każdego
 * powodu — nie zdradza, czy konto o takim adresie istnieje.
 */
export function NiewaznyOdnosnikResetu() {
  return (
    <UkladWejscia
      tytul="Ten odnośnik już nie działa"
      wstep="Odnośnik do ustawienia nowego hasła jest ważny przez godzinę i tylko raz. Poproś o nowy — wyślemy go na adres e-mail konta."
    >
      <div className="potwierdzenie__akcje" data-testid="reset-niewazny">
        <Link className="przycisk przycisk-glowny" href="/zapomnialem-hasla">
          Wyślij nowy odnośnik
        </Link>
        <Link className="odnosnik odnosnik--dotyk" href="/logowanie">
          Zaloguj się
        </Link>
      </div>
    </UkladWejscia>
  )
}
