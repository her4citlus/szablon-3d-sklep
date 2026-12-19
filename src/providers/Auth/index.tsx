'use client'

import type { User } from '@/payload-types'

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'

import { odczytajBledy, type BledySerwera } from '@/components/sklep/konto/odpowiedz'

/**
 * Nieudane logowanie z kodem HTTP odpowiedzi (0 = brak połączenia) i resztą odczytanych błędów,
 * żeby formularz odróżnił złe hasło od limitu prób i awarii (`zdanieLogowania`).
 */
export class BladLogowania extends Error {
  readonly bledy: BledySerwera

  constructor(bledy: BledySerwera) {
    super(`Logowanie nieudane (HTTP ${bledy.status})`)
    this.name = 'BladLogowania'
    this.bledy = bledy
  }
}

type Login = (args: { email: string; password: string }) => Promise<User>

type Logout = () => Promise<void>

type AuthContext = {
  login: Login
  logout: Logout
  setUser: (user: User | null) => void
  status: 'loggedIn' | 'loggedOut' | undefined
  /** `undefined`: sesja jeszcze nieznana (wczytuje się albo serwer nie odpowiedział); `null`: gość. */
  user?: User | null
}

const Context = createContext({} as AuthContext)

const NAGLOWKI = { 'Content-Type': 'application/json' }

const jestKlientem = (wartosc: unknown): wartosc is User =>
  typeof wartosc === 'object' && wartosc !== null && 'id' in wartosc

/** Adresy względne: przeglądarka woła ten sam adres, z którego przyszła strona (bez NEXT_PUBLIC_SERVER_URL). */
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>()

  // used to track the single event of logging in or logging out
  // useful for `useEffect` hooks that should only run once
  const [status, setStatus] = useState<'loggedIn' | 'loggedOut' | undefined>()

  const login = useCallback<Login>(async (args) => {
    const res = await fetch('/api/users/login', {
      body: JSON.stringify({ email: args.email, password: args.password }),
      credentials: 'include',
      headers: NAGLOWKI,
      method: 'POST',
    }).catch(() => null)

    if (!res?.ok) throw new BladLogowania(await odczytajBledy(res))

    const tresc: unknown = await res.json().catch(() => null)
    const zalogowany = (tresc as { user?: unknown } | null)?.user
    if (!jestKlientem(zalogowany)) {
      throw new BladLogowania({ status: res.status, pola: {}, komunikat: null, ponowZaS: null })
    }
    setUser(zalogowany)
    setStatus('loggedIn')
    return zalogowany
  }, [])

  const logout = useCallback<Logout>(async () => {
    const res = await fetch('/api/users/logout', {
      credentials: 'include',
      headers: NAGLOWKI,
      method: 'POST',
    }).catch(() => null)

    if (!res?.ok) throw new Error('Nie udało się wylogować.')
    setUser(null)
    setStatus('loggedOut')
  }, [])

  useEffect(() => {
    let aktualne = true
    const fetchMe = async () => {
      const res = await fetch('/api/users/me', {
        credentials: 'include',
        headers: NAGLOWKI,
        method: 'GET',
      }).catch(() => null)
      if (!aktualne) return

      // 401 to pewna odpowiedź „gość”. Inne błędy (sieć, 5xx) nie mówią nic o sesji: `user` zostaje
      // `undefined`, żeby nikt (np. PorzadekKoszyka) nie potraktował zalogowanego klienta jak gościa.
      if (res?.status === 401) {
        setUser(null)
        return
      }
      if (!res?.ok) return

      const tresc: unknown = await res.json().catch(() => undefined)
      if (!aktualne || tresc === undefined) return
      const meUser = (tresc as { user?: unknown } | null)?.user
      setUser(jestKlientem(meUser) ? meUser : null)
      setStatus(jestKlientem(meUser) ? 'loggedIn' : undefined)
    }

    void fetchMe()
    return () => {
      aktualne = false
    }
  }, [])

  return (
    <Context.Provider value={{ login, logout, setUser, status, user }}>{children}</Context.Provider>
  )
}

export const useAuth = (): AuthContext => useContext(Context)
