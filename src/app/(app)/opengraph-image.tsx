import { ImageResponse } from 'next/og'

import { pobierzUstawienia } from '@/lib/sklep'
import { akcentStrony, kluczAkcentu } from '@/lib/sklep/akcent'
import { tekstNaAkcencie } from '@/lib/sklep/kontrast'
import { AKCENTY } from '@/lib/sklep/stale'

/**
 * Domyślny obraz udostępniania (og:image, twitter:image) dla stron bez własnego zdjęcia: nazwa
 * i podpis sklepu na kolorze akcentu. ImageResponse jest częścią Next (next/og), bez pakietów.
 * Generowany po stronie serwera; dane z tej samej pamięci podręcznej co strony (znacznik „sklep”),
 * więc zmiana nazwy albo akcentu w panelu odświeża też obraz. Krój: domyślny z next/og (Geist).
 */
export const alt = 'Nazwa sklepu na kolorze akcentu'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

/** Kolor tła i tekstu obrazu — ten sam akcent, który widzi klient na stronie. */
function koloryObrazu(akcent: string, naAkcencie: string): { tlo: string; tekst: string } {
  const wynik = akcentStrony(akcent, naAkcencie)
  if (wynik.zmienne) {
    return { tlo: wynik.zmienne['--akcent-wlasny'], tekst: wynik.zmienne['--na-akcencie-wlasny'] }
  }
  const tlo = AKCENTY.find((a) => kluczAkcentu(a.hex) === wynik.klucz)?.hex ?? AKCENTY[0].hex
  return { tlo, tekst: tekstNaAkcencie(tlo).kolor }
}

export default async function ObrazUdostepniania() {
  const ustawienia = await pobierzUstawienia()
  const { tlo, tekst } = koloryObrazu(ustawienia.akcent, ustawienia.naAkcencie)
  const podpis = ustawienia.podpis || 'Druk 3D na zamówienie'
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-end',
          padding: 80,
          background: tlo,
          color: tekst,
        }}
      >
        <div style={{ fontSize: 112, lineHeight: 1.05, letterSpacing: -3 }}>{ustawienia.nazwa}</div>
        <div style={{ marginTop: 28, fontSize: 40, lineHeight: 1.3, opacity: 0.85 }}>{podpis}</div>
      </div>
    ),
    size,
  )
}
