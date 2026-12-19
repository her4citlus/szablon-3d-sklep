// @vitest-environment node
/**
 * Klucz limitu prób dla IPv6 (waga MEDIUM): klient dostaje zwykle całą sieć /64,
 * więc pełny adres IPv6 jako klucz pozwalał obejść każdy limit zmianą adresu w tej sieci.
 * Kluczem jest prefiks /64, a `::ffff:a.b.c.d` (IPv4 w zapisie IPv6) — zwykły adres IPv4.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  LIMITY,
  NAGLOWEK_ADRESU_POLACZENIA,
  adresKlienta,
  kluczAdresu,
  sprawdzLimit,
  wyczyscLimity,
} from '@/lib/bezpieczenstwo/limitProb'

beforeEach(() => {
  wyczyscLimity()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('kluczAdresu', () => {
  it('adres IPv4 bez zmian', () => {
    expect(kluczAdresu('203.0.113.7')).toBe('203.0.113.7')
    expect(kluczAdresu(' 203.0.113.7 ')).toBe('203.0.113.7')
  })

  it.each([
    '2001:db8:1:2:3:4:5:6',
    '2001:0db8:0001:0002:ffff:ffff:ffff:ffff',
    '2001:DB8:1:2::1',
    '2001:db8:1:2::',
    '[2001:db8:1:2::abcd]',
    '[2001:db8:1:2::abcd]:443',
    '2001:db8:1:2::9%eth0',
    '2001:db8:1:2:0:0:0:0',
  ])('%s: prefiks /64 2001:db8:1:2::/64', (adres) => {
    expect(kluczAdresu(adres)).toBe('2001:db8:1:2::/64')
  })

  it('inna sieć /64 to inny klucz', () => {
    expect(kluczAdresu('2001:db8:1:3::1')).toBe('2001:db8:1:3::/64')
    expect(kluczAdresu('2001:db8:1:3::1')).not.toBe(kluczAdresu('2001:db8:1:2::1'))
  })

  it('skrócone „::” na początku i w środku', () => {
    expect(kluczAdresu('::1')).toBe('0:0:0:0::/64')
    expect(kluczAdresu('2001:db8::1')).toBe('2001:db8:0:0::/64')
    expect(kluczAdresu('2001:db8::1:2:3:4')).toBe('2001:db8:0:0::/64')
    expect(kluczAdresu('2001:db8:0:0:1::')).toBe('2001:db8:0:0::/64')
  })

  it('strefa (%eth0) jest pomijana', () => {
    expect(kluczAdresu('fe80::1%eth0')).toBe('fe80:0:0:0::/64')
    expect(kluczAdresu('fe80::2%25eth0')).toBe('fe80:0:0:0::/64')
  })

  it.each([
    '::ffff:192.0.2.1',
    '::FFFF:192.0.2.1',
    '[::ffff:192.0.2.1]',
    '::ffff:c000:201',
    '0:0:0:0:0:ffff:192.0.2.1',
  ])('IPv4 w zapisie IPv6 (%s) to adres IPv4', (adres) => {
    expect(kluczAdresu(adres)).toBe('192.0.2.1')
  })

  it('IPv4 z portem: sam adres', () => {
    expect(kluczAdresu('203.0.113.7:51234')).toBe('203.0.113.7')
  })

  it('coś, co nie jest adresem: bez zmian (z obcięciem do 64 znaków)', () => {
    expect(kluczAdresu('nieznany')).toBe('nieznany')
    expect(kluczAdresu('2001:db8::1::2')).toBe('2001:db8::1::2')
    expect(kluczAdresu('12345::1')).toBe('12345::1')
    expect(kluczAdresu('1:2:3:4:5:6:7')).toBe('1:2:3:4:5:6:7')
    expect(kluczAdresu('256.1.1.1')).toBe('256.1.1.1')
    expect(kluczAdresu('x'.repeat(100))).toHaveLength(64)
  })
})

describe('adresKlienta i limit dla IPv6', () => {
  it('ZAUFANE_PROXY=1: adresy z jednej sieci /64 dzielą jeden licznik', () => {
    vi.stubEnv('ZAUFANE_PROXY', '1')
    const regula = LIMITY.logowanie
    let ostatni = { dozwolone: true, ponowZaS: 0 }
    for (let i = 1; i <= regula.limit + 1; i++) {
      const ip = adresKlienta(
        new Headers({ 'x-forwarded-for': `2001:db8:aa:bb::${i.toString(16)}` }),
      )
      ostatni = sprawdzLimit('logowanie', ip)
    }
    expect(ostatni.dozwolone).toBe(false)
  })

  it('ZAUFANE_PROXY=0: adres połączenia ::ffff:a.b.c.d (Node przy gnieździe IPv6) to IPv4', () => {
    vi.stubEnv('ZAUFANE_PROXY', '0')
    const naglowki = new Headers({ [NAGLOWEK_ADRESU_POLACZENIA]: '::ffff:198.51.100.4' })
    expect(adresKlienta(naglowki)).toBe('198.51.100.4')
  })

  it('brak adresu: „nieznany”', () => {
    vi.stubEnv('ZAUFANE_PROXY', '1')
    expect(adresKlienta(new Headers())).toBe('nieznany')
  })
})
