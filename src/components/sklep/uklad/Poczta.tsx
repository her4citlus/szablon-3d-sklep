import { adresPoczty } from '@/lib/sklep/sprzedawca'

interface PocztaProps {
  email: string
  className?: string
}

/** E-mail sklepu z ustawień: odnośnik `mailto:`, a gdy wpis nie jest samym adresem — zwykły tekst. */
export function Poczta({ email, className }: PocztaProps) {
  const adres = adresPoczty(email)
  if (!adres) return <span className={className}>{email}</span>
  return (
    <a className={className} href={adres}>
      {email}
    </a>
  )
}
