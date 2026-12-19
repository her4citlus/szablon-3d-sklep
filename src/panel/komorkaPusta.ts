/**
 * Kolumna listy, w której puste pole ma znaczenie („Puste = bez limitu”): zamiast kreski słowo.
 * Plik bez importów serwerowych i klienckich — tylko ścieżka komponentu dla konfiguracji.
 */
const KOMORKA = '@/panel/KomorkaZPustymSlowem#KomorkaZPustymSlowem'

export const komorkaPusta = (pusty: string) => ({ path: KOMORKA, clientProps: { pusty } })
