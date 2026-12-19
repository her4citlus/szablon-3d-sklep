/** Komunikat nad formularzem logowania do panelu. */
export function PrzedLogowaniem() {
  return (
    <p className="sklep-przed-logowaniem">
      Tu logują się administratorzy sklepu. Klienci logują się{' '}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- panel (payload) i witryna (app) mają osobne układy główne, więc przejście musi przeładować stronę. */}
      <a href="/logowanie">na stronie sklepu</a>, żeby zobaczyć swoje zamówienia i adresy.
    </p>
  )
}
