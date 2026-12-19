/**
 * Nazwy plików pokazowych w kolekcjach upload. Gdy plik o tej nazwie już leży na dysku, Payload
 * zapisuje nowy pod zmienioną nazwą: podbija liczbę na końcu albo ją dopisuje
 * (`wazon-spirala.glb` → `wazon-spirala-3.glb`, `brelok-hex-2.webp` → `brelok-hex-7.webp`).
 * Wcześniejszy seed szukał tylko dokładnej nazwy, więc każde uruchomienie na bazie z taką
 * przemianowaną kopią dokładało kolejną. Rdzeń nazwy pozwala rozpoznać wszystkie te kopie.
 */
const WZOR_NAZWY = /^(.*?)(?:-\d+)?(\.[^.]+)$/

/** Rdzeń nazwy: bez jednej liczby na końcu (`-7`), z rozszerzeniem, małymi literami. */
export function rdzenPliku(nazwa: string): string {
  const dopasowanie = WZOR_NAZWY.exec(nazwa.toLowerCase())
  return dopasowanie ? `${dopasowanie[1]}${dopasowanie[2]}` : nazwa.toLowerCase()
}

/** Część nazwy do zapytania `like` (bez rozszerzenia i liczby): zawęża kandydatów w bazie. */
export function trzonPliku(nazwa: string): string {
  return rdzenPliku(nazwa).replace(/\.[^.]+$/, '')
}
