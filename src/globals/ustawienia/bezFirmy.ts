/**
 * Zakładka „Bez firmy” w Ustawieniach sklepu: licznik limitu działalności nierejestrowanej
 * na pulpicie (`src/panel/pulpit/limitBezFirmy.ts`). Kwota limitu w groszach.
 */
import type { Tab } from 'payload'

import { adminOnlyFieldAccess } from '@/access/adminOnlyFieldAccess'
import { komponentyKwoty, walidujGrosze } from '@/panel/kwota/pole'
import { LIMIT_KWARTALNY_2026_GROSZE, ZRODLO_LIMITU } from '@/panel/pulpit/limitBezFirmy'

export const zakladkaBezFirmy: Tab = {
  label: 'Bez firmy',
  fields: [
    {
      name: 'bezFirmy',
      label: 'Sprzedaż bez firmy',
      type: 'group',
      // Global jest publiczny (nazwa, kolory, stopka); limit przychodu widzi tylko administrator.
      access: { read: adminOnlyFieldAccess },
      admin: {
        description:
          'Gdy sprzedajesz bez firmy, pulpit pokazuje przychód z opłaconych zamówień w bieżącym kwartale na tle limitu. To pomoc w pilnowaniu limitu, nie porada prawna ani podatkowa.',
      },
      fields: [
        {
          name: 'wlaczone',
          label: 'Sprzedaję bez firmy (działalność nierejestrowana)',
          type: 'checkbox',
          defaultValue: false,
        },
        {
          name: 'limitKwartalnyGroszy',
          label: 'Limit przychodu na kwartał',
          type: 'number',
          min: 0,
          defaultValue: LIMIT_KWARTALNY_2026_GROSZE,
          validate: walidujGrosze,
          admin: {
            condition: (_, rodzenstwo) => Boolean(rodzenstwo?.wlaczone),
            description: `Kwota w złotych. W 2026 r. limit wynosi 10 813,50 zł na kwartał (225% minimalnego wynagrodzenia). Kwota zmienia się razem z minimalnym wynagrodzeniem: sprawdzaj ją na początku każdego roku na ${ZRODLO_LIMITU}`,
            components: komponentyKwoty(),
          },
        },
      ],
    },
  ],
}
