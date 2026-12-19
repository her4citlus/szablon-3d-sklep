import Link from 'next/link'

/** Odnośnik „Rachunek do druku” w podsumowaniu zamówienia; otwiera rachunek w nowej karcie. */
export function OdnosnikRachunku({ zamowienieId }: { zamowienieId: number | string }) {
  return (
    <p className="sklep-rachunek-odnosnik">
      <Link
        href={`/admin/rachunek/${encodeURIComponent(String(zamowienieId))}`}
        target="_blank"
        rel="noopener"
        className="btn btn--style-secondary btn--size-small"
      >
        Rachunek do druku
      </Link>
    </p>
  )
}
