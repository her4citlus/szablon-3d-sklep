// @vitest-environment node
/**
 * CSP po usunięciu podglądu na żywo i pól z edytorem kodu (XII 2026):
 * - nikt (także sam sklep) nie osadza stron sklepu w ramce: `frame-ancestors 'none'`, `X-Frame-Options: DENY`;
 * - panel nie pobiera edytora Monaco z jsDelivr, bo żadna kolekcja ani global nie ma pola `code`/`json`.
 *   Jeśli takie pole wróci, ten test przypomni o wyjątku dla CDN w `next.config.ts`.
 */
import type { Field } from 'payload'
import { describe, expect, it } from 'vitest'

import config from '@/payload.config'
import konfiguracjaNext from '../../../next.config'

async function naglowki(zrodlo: string): Promise<Map<string, string>> {
  const reguly = (await konfiguracjaNext.headers?.()) ?? []
  const wynik = new Map<string, string>()
  // Późniejsza reguła nadpisuje wcześniejszą (tak składa je Next dla pasującej ścieżki).
  for (const regula of reguly.filter((r) => r.source === '/:path*' || r.source === zrodlo)) {
    for (const { key, value } of regula.headers) wynik.set(key, value)
  }
  return wynik
}

/** Typy wszystkich pól, także zagnieżdżonych (grupy, tablice, zakładki, wiersze, bloki). */
function typyPol(pola: Field[]): string[] {
  return pola.flatMap((pole): string[] => {
    const zagniezdzone: Field[] = [
      ...('fields' in pole && Array.isArray(pole.fields) ? pole.fields : []),
      ...('tabs' in pole ? pole.tabs.flatMap((zakladka) => zakladka.fields) : []),
      ...('blocks' in pole ? pole.blocks.flatMap((blok) => blok.fields) : []),
    ]
    return [pole.type, ...typyPol(zagniezdzone)]
  })
}

describe('CSP i ramki', () => {
  it.each(['/', '/admin/:path*'])('%s: żadna strona nie osadzi sklepu w ramce', async (zrodlo) => {
    const n = await naglowki(zrodlo)
    expect(n.get('Content-Security-Policy')).toContain("frame-ancestors 'none'")
    expect(n.get('X-Frame-Options')).toBe('DENY')
  })

  it('panel bez wyjątku dla jsDelivr, bo nie ma pól z edytorem kodu', async () => {
    expect((await naglowki('/admin/:path*')).get('Content-Security-Policy')).not.toContain(
      'jsdelivr',
    )
    const cfg = await config
    const widoczne = [
      ...cfg.collections.filter((k) => !k.admin?.hidden),
      ...cfg.globals.filter((g) => !g.admin?.hidden),
    ]
    for (const encja of widoczne) {
      expect(typyPol(encja.fields), encja.slug).not.toContain('code')
      expect(typyPol(encja.fields), encja.slug).not.toContain('json')
    }
  })
})
