/**
 * Zabezpieczenia kont z audytu (A-05, A-10, A-12, A-13, A-20) w jednym miejscu, żeby konfiguracja
 * kolekcji (`./index.ts`) potrzebowała tylko dwóch linii: `...opcjeAuthBezpieczenstwa` w `auth`
 * i haków z `hakiBezpieczenstwaKont`.
 */
import type { CollectionConfig } from 'payload'

import { limitProbKont } from './hooks/limitProbKont'
import { politykaHasla, rejestracjaBezZdradzania, wymagajObecnegoHasla } from './hooks/hasloIKonto'
import { ochronaLogowania, poUdanymLogowaniu } from './hooks/ochronaLogowania'
import { wyrownajCzasProsbyOReset, zmierzWysylkeResetu } from './hooks/wyrownanieCzasuResetu'
import { emailResetuHasla } from './resetHasla'

type Auth = Exclude<CollectionConfig['auth'], boolean | undefined>

export const opcjeAuthBezpieczenstwa = {
  // Bez twardej blokady konta (A-10): zamiast niej limity w `ochronaLogowania`.
  maxLoginAttempts: 0,
  forgotPassword: emailResetuHasla,
} satisfies Partial<Auth>

export const hakiBezpieczenstwaKont = {
  beforeOperation: [
    limitProbKont,
    ochronaLogowania,
    wymagajObecnegoHasla,
    politykaHasla,
    rejestracjaBezZdradzania,
    // Ostatni: wyrównanie czasu dopiero po limitach (odmowa 429 nie czeka).
    wyrownajCzasProsbyOReset,
  ],
  afterLogin: [poUdanymLogowaniu],
  afterForgotPassword: [zmierzWysylkeResetu],
} satisfies CollectionConfig['hooks']
