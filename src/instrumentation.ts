/**
 * Punkt startowy Next: wywoływany raz przy starcie w każdym środowisku (Node i edge).
 * Cała praca jest w `./instrumentation-node` (kontrola konfiguracji, adres połączenia, porządki
 * okresowe). Import musi stać wewnątrz warunku z `NEXT_RUNTIME === 'nodejs'` — tylko wtedy Next
 * pomija go przy budowaniu wersji edge, w której Payload się nie kompiluje.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { uruchomNode } = await import('./instrumentation-node')
    await uruchomNode()
  }
}
