/**
 * `/favicon.ico` → ikona sklepu (`src/app/(app)/icon.svg`).
 *
 * Strony panelu Payload podają ikonę w metadanych, które Next wysyła strumieniem dopiero w treści
 * strony. Przeglądarka, która nie znalazła ikony w `<head>`, sama pyta o `/favicon.ico` — bez tej
 * trasy dostawała 404, a konsola panelu (np. pulpitu) pokazywała błąd „Failed to load resource”.
 * Przekierowanie wskazuje ten sam plik ikony co witryna, więc jest jedno źródło wyglądu.
 */
import ikona from '../(app)/icon.svg'

export const dynamic = 'force-static'

/** Adres pliku ikony po zbudowaniu (import pliku daje obiekt z `src` albo sam adres). */
const adresIkony: string = typeof ikona === 'string' ? ikona : (ikona as { src: string }).src

/**
 * Przekierowanie tymczasowe z krótkim czasem w pamięci podręcznej: adres pliku ikony zawiera skrót
 * treści i zmienia się po aktualizacji sklepu — trwałe (308) przekierowanie prowadziłoby na stary plik.
 */
const CZAS_W_PAMIECI_S = 300

export function GET(): Response {
  return new Response(null, {
    status: 307,
    headers: { Location: adresIkony, 'Cache-Control': `public, max-age=${CZAS_W_PAMIECI_S}` },
  })
}
