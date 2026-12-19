/** Odnośnik do strony śledzenia u przewoźnika (`adresSledzenia`), otwierany w nowej karcie. */
export function OdnosnikSledzenia({ adres }: { adres: string }) {
  return (
    <a
      className="odnosnik odnosnik--dotyk"
      href={adres}
      target="_blank"
      rel="noopener noreferrer"
      data-testid="sledz-przesylke"
    >
      Śledź przesyłkę<span className="vh"> (strona przewoźnika, nowa karta)</span>
    </a>
  )
}
