import { bezSierotek } from '@/lib/sklep/tekst'
import { przewidywanaWysylka, zdanieOTerminie, type PlanWysylki } from '@/lib/sklep/terminWysylki'

interface TerminWysylkiProps {
  /** Plan z serwera (z dzisiejszym dniem w Polsce) albo null, gdy sklep nie liczy terminu. */
  plan: PlanWysylki | null
  /** Sztuki w koszyku — większe zamówienie może wydłużyć druk. */
  sztuk: number
}

/**
 * „Zamów dziś, wyślemy około …” pod podsumowaniem zamówienia. Bez zegara przeglądarki: „dziś”
 * przychodzi z serwera, więc tekst jest ten sam przy renderze na serwerze i w przeglądarce.
 * Ten sam termin serwer zapisuje w zamówieniu i podaje w e-mailu.
 */
export function TerminWysylki({ plan, sztuk }: TerminWysylkiProps) {
  if (!plan) return null
  return (
    <p className="formularz__podpowiedz" data-termin-wysylki="">
      {bezSierotek(zdanieOTerminie(przewidywanaWysylka(plan, sztuk), plan.dzis))}
    </p>
  )
}
