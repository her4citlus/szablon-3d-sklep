import type { Endpoint } from 'payload'

/**
 * Zamyka endpoint Payload „pierwszy użytkownik” (`POST /api/users/first-register`), którym na pustej
 * bazie każdy, kto pierwszy trafił na adres sklepu, zakładał konto z pominięciem kontroli dostępu.
 * Endpointy kolekcji z konfiguracji są sprawdzane przed wbudowanymi, więc ten zastępuje oryginał.
 * Ekran `/admin/create-first-user` pokaże poniższy komunikat zamiast zakładać konto.
 *
 * Pierwszego administratora tworzy polecenie na serwerze: `pnpm admin:utworz` albo `pnpm seed`.
 */
export const KOMUNIKAT_PIERWSZEJ_REJESTRACJI =
  'Konta administratora nie zakłada się w przeglądarce. Uruchom na serwerze polecenie „pnpm admin:utworz”, a potem zaloguj się do panelu.'

export const zamknietaPierwszaRejestracja: Endpoint = {
  path: '/first-register',
  method: 'post',
  handler: () =>
    Response.json(
      { errors: [{ message: KOMUNIKAT_PIERWSZEJ_REJESTRACJI }] },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    ),
}
