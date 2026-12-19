const ADRES = 'https://example.com/a//b' // dwa ukośniki w napisie to nie komentarz

export function Kafel({ nazwa }: { nazwa: string }) {
  return (
    <a
      href={ADRES}
      className="kafel transition-opacity duration-200"
      style={{ transition: 'opacity 150ms, transform 150ms' }}
      data-testid="kafel-produktu"
    >
      <span>{nazwa}</span>
      <span className="cena">39,00 zł</span>
      <span>Powrót do listy (to-do: nic)</span>
    </a>
  )
}
