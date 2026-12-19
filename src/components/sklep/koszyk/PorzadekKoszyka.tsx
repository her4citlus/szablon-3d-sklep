'use client'

import { useCart, useEcommerce } from '@payloadcms/plugin-ecommerce/client/react'
import { createContext, use, useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

import { dodawanieCzeka, koszykZamowiony } from '@/lib/sklep/koszyk'
import { useAuth } from '@/providers/Auth'

/** Nowy pusty koszyk klienta — po nim wtyczka przestaje wczytywać koszyk już zamówiony. */
async function zalozNowyKoszyk(klientId: number | string): Promise<boolean> {
  try {
    const odpowiedz = await fetch('/api/carts', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customer: klientId, currency: 'PLN', items: [] }),
    })
    return odpowiedz.ok
  } catch {
    return false
  }
}

/** Ile najdłużej dodanie do koszyka czeka na odłożenie zamówionego koszyka (potem komunikat). */
export const MAKS_CZEKANIA_NA_KOSZYK_MS = 15_000
const ODSTEP_SPRAWDZANIA_MS = 50
/**
 * Ile razy ten sam koszyk zamówiony może wrócić do wtyczki po odłożeniu. Wtyczka przy starcie
 * wczytuje koszyk dwiema drogami naraz (pamięć przeglądarki i konto klienta); spóźniona odpowiedź
 * potrafi przywrócić koszyk zamówiony już po założeniu zastępczego — wtedy wystarczy ponownie
 * wyczyścić sesję i wczytać klienta (najnowszym koszykiem jest już zastępczy). Limit chroni przed pętlą.
 */
const MAKS_POWROTOW_KOSZYKA = 3

type KoszykWtyczki = ReturnType<typeof useCart>['cart']
type DodajDoKoszyka = ReturnType<typeof useCart>['addItem']

/** Koszyk gotowy do dodawania: najnowsza funkcja `addItem` wtyczki i koszyk, do którego doda. */
export interface GotowyKoszyk {
  addItem: DodajDoKoszyka
  cart: KoszykWtyczki
}

const KLUCZ_KOSZYKA_WTYCZKI = 'cart'

function koszykWPamieci(): boolean {
  try {
    return localStorage.getItem(KLUCZ_KOSZYKA_WTYCZKI) !== null
  } catch {
    return false
  }
}

/** Czy dodawanie musi teraz czekać — liczone przy każdym sprawdzeniu ze stanu ostatniego renderu. */
const KontekstOdkladania = createContext<() => boolean>(() => false)

/**
 * Czeka, aż witryna odłoży koszyk zamówiony (patrz `PorzadekKoszyka`), i zwraca koszyk gotowy do
 * dodawania — albo `null` po `MAKS_CZEKANIA_NA_KOSZYK_MS`. Dodawanie musi iść przez to: wtyczka
 * dodaje do koszyka, który akurat trzyma, a w trakcie odkładania jest to koszyk już zamówiony
 * (serwer go odrzuca) albo chwilowo żaden (wtyczka założyłaby koszyk, który zaraz potem zastąpi
 * wczytanie klienta) — produkt znikał z koszyka bez komunikatu.
 */
export function usePoczekajNaKoszyk(): () => Promise<GotowyKoszyk | null> {
  const { addItem, cart } = useCart()
  const czeka = use(KontekstOdkladania)
  // Wartości z ostatniego zatwierdzonego renderu: `addItem` wtyczki pamięta identyfikator koszyka,
  // więc po odłożeniu trzeba wziąć nową funkcję, nie tę z chwili kliknięcia.
  const najnowsze = useRef({ addItem, cart })
  useEffect(() => {
    najnowsze.current = { addItem, cart }
  }, [addItem, cart])

  return useCallback(async () => {
    const koniec = Date.now() + MAKS_CZEKANIA_NA_KOSZYK_MS
    while (czeka()) {
      if (Date.now() > koniec) return null
      await new Promise((gotowe) => setTimeout(gotowe, ODSTEP_SPRAWDZANIA_MS))
    }
    const { addItem: dodaj, cart: koszyk } = najnowsze.current
    return { addItem: dodaj, cart: koszyk }
  }, [czeka])
}

/**
 * Odkłada koszyk, z którego powstało już zamówienie.
 *
 * Serwer po zamówieniu zostawia koszyk z datą `purchasedAt`, a wtyczka sklepu wczytuje go dalej
 * (gościowi z pamięci przeglądarki, klientowi z konta: `user.cart.docs[0]`, najnowszy koszyk).
 * Dodawanie do takiego koszyka serwer odrzuca, więc witryna go porzuca: gość dostaje nowy koszyk
 * przy pierwszym dodaniu, a zalogowany klient — od razu, bo inaczej wtyczka wczytałaby stary
 * ponownie. `clearSession` zeruje we wtyczce także klienta (adresy), dlatego po nim zawsze idzie
 * `onLogin`, który wczytuje klienta od nowa.
 * Gdy płatność się nie uda, serwer zwalnia koszyk (czyści `purchasedAt`) i ten kod go nie rusza.
 *
 * Komponent udostępnia też `usePoczekajNaKoszyk`: dodawanie czeka do końca wczytywania koszyka
 * przez wtyczkę i do końca odkładania (`dodawanieCzeka`). Klient klikający „Dodaj do koszyka”
 * zaraz po wejściu na stronę trafiał wcześniej do koszyka zamówionego albo do koszyka, który zaraz
 * potem podmieniało wczytanie klienta.
 */
export function PorzadekKoszyka({ children }: { children?: ReactNode }) {
  const { cart } = useCart()
  const { clearSession, onLogin, user: klientWtyczki } = useEcommerce()
  const { user } = useAuth()
  /** Ile razy odkładaliśmy dany koszyk: zastępczy zakładamy tylko za pierwszym razem. */
  const proby = useRef(new Map<string, number>())
  const zakladanie = useRef(false)
  const wczytajKlienta = useRef(false)
  /** Numer ostatniego odkładania: kończy je tylko jego własne wczytanie klienta, nie wcześniejsze. */
  const pokolenie = useRef(0)
  /** Od założenia zastępczego koszyka do końca ponownego wczytania klienta. */
  const [odkladanie, ustawOdkladanie] = useState(false)

  useEffect(() => {
    // `user === undefined`: sesja jeszcze się wczytuje — nie wiadomo, czy to gość.
    if (!cart || !koszykZamowiony(cart) || user === undefined || zakladanie.current) return
    if (!user) {
      clearSession()
      return
    }
    const id = String(cart.id)
    const proba = proby.current.get(id) ?? 0
    // Koszyk wraca w kółko: zostaje stan pusty w witrynie (`pozycjeKoszyka` pomija koszyk
    // zamówiony), dodawanie czeka do limitu i pokazuje komunikat; nie czyścimy sesji bez końca.
    if (proba > MAKS_POWROTOW_KOSZYKA) return
    proby.current.set(id, proba + 1)
    pokolenie.current += 1
    ustawOdkladanie(true)
    if (proba > 0) {
      // Zastępczy koszyk już jest — spóźniona odpowiedź wtyczki przywróciła stary.
      wczytajKlienta.current = true
      clearSession()
      return
    }
    const mojePokolenie = pokolenie.current
    zakladanie.current = true
    void zalozNowyKoszyk(user.id).then((zalozony) => {
      zakladanie.current = false
      if (!zalozony) {
        // Nie wyszło (sieć, limit): spróbujemy przy następnej zmianie koszyka albo po odświeżeniu.
        proby.current.delete(id)
        if (pokolenie.current === mojePokolenie) ustawOdkladanie(false)
        return
      }
      wczytajKlienta.current = true
      clearSession()
    })
  }, [cart, clearSession, user])

  useEffect(() => {
    if (cart || !wczytajKlienta.current) return
    wczytajKlienta.current = false
    const mojePokolenie = pokolenie.current
    // Błąd wczytania klienta zostawia pusty koszyk; następne wejście na stronę próbuje od nowa.
    onLogin()
      .catch(() => {})
      .finally(() => {
        if (pokolenie.current === mojePokolenie) ustawOdkladanie(false)
      })
  }, [cart, onLogin])

  const stan = useRef({ odkladanie, cart, user, klientWtyczki })
  useEffect(() => {
    stan.current = { odkladanie, cart, user, klientWtyczki }
  }, [odkladanie, cart, user, klientWtyczki])
  const czeka = useCallback(
    () =>
      dodawanieCzeka({
        odkladanie: stan.current.odkladanie,
        koszyk: stan.current.cart,
        zalogowany: stan.current.user === undefined ? undefined : Boolean(stan.current.user),
        klient: stan.current.klientWtyczki as Parameters<typeof dodawanieCzeka>[0]['klient'],
        koszykWPamieci: koszykWPamieci(),
      }),
    [],
  )

  return <KontekstOdkladania value={czeka}>{children}</KontekstOdkladania>
}
