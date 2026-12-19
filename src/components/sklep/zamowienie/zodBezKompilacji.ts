/**
 * Zod w przeglądarce bez kompilowania schematów.
 *
 * Już przy tworzeniu schematu obiektu Zod próbuje `Function("")`, żeby sprawdzić, czy wolno mu
 * kompilować walidację. CSP sklepu tego zabrania (brak `unsafe-eval`), a sama próba trafia do
 * przeglądarki jako naruszenie CSP. Tryb `jitless` ją pomija.
 *
 * Schemat zamówienia powstaje przy wczytaniu modułu `@/lib/zamowienie/schemat`, dlatego ten plik
 * musi być zaimportowany PRZED nim — jako pierwszy import formularza. Tylko w przeglądarce: serwer
 * nie ma CSP i może kompilować.
 */
import { config } from 'zod'

if (typeof window !== 'undefined') config({ jitless: true })
