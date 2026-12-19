/**
 * Własny napis klienta pod nazwą produktu w panelu (podsumowanie zamówienia, kolejka druku).
 * Napis jest tylko tekstem — React go escapuje. Style: `src/app/(payload)/_napis.scss`.
 */
export function NapisPozycji({
  napis,
  numerZamowienia,
}: {
  napis: string | null | undefined
  numerZamowienia?: string | null
}) {
  if (!napis) return null
  return (
    <span className="sklep-napis">
      Napis: <q className="sklep-napis__tekst">{napis}</q>
      {numerZamowienia && <span className="sklep-napis__zamowienie"> · {numerZamowienia}</span>}
    </span>
  )
}
