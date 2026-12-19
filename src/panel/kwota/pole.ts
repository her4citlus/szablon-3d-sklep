/**
 * Wspólne ustawienia pól z kwotą w groszach: pole w złotych w formularzu, „16,99 zł” w kolumnie
 * listy i walidacja serwera (`walidujGrosze`). Plik bez importów serwerowych.
 */
import { walidujGrosze } from './kwota'

export const POLE_KWOTY = '@/panel/kwota/PoleKwoty#PoleKwoty'
export const KOMORKA_KWOTY = '@/panel/kwota/KomorkaKwoty#KomorkaKwoty'

/** Komponenty pola kwoty; `Cell` można podmienić (np. dopłata pokazuje „bez dopłaty”). */
export const komponentyKwoty = (Cell: string = KOMORKA_KWOTY) => ({ Field: POLE_KWOTY, Cell })

export { walidujGrosze }
