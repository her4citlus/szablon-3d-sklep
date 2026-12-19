'use client'

import { SlugField } from '@payloadcms/ui'
import type { SlugFieldClientProps } from 'payload'

/**
 * Pole slug z Payload z opisem pod spodem — wbudowany komponent opisu pola nie pokazuje,
 * a sprzedawca powinien wiedzieć, skąd się bierze adres i czemu jest zablokowany.
 */
export function PoleAdresu(props: SlugFieldClientProps) {
  const opis = props.field.admin?.description
  return (
    <div className="sklep-pole-adresu">
      <SlugField {...props} />
      {typeof opis === 'string' && <p className="field-description">{opis}</p>}
    </div>
  )
}
