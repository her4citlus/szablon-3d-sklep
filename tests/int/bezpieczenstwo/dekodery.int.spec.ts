/**
 * Dekodery modeli 3D (Draco, KTX2/Basis) z serwera sklepu zamiast z www.gstatic.com: brak obcego
 * kodu i brak wysyłania adresu IP klienta do Google; CSP bez wyjątku dla gstatic.
 */
import { readFileSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import { DEKODERY_MODELI, ustawDekoderyLokalne } from '@/components/sklep/model/Model3D'
import konfiguracjaNext from '../../../next.config'

const KATALOG = process.cwd()
/** `three` w wersji, z którą zainstalowano @google/model-viewer (ten sam DRACOLoader i KTX2Loader). */
const THREE = path.join(
  realpathSync(path.join(KATALOG, 'node_modules/@google/model-viewer')),
  '../../three',
)

const PLIKI = {
  draco: {
    adres: DEKODERY_MODELI.dracoDecoderLocation,
    zrodlo: 'examples/jsm/libs/draco/gltf',
    nazwy: ['draco_decoder.js', 'draco_decoder.wasm', 'draco_wasm_wrapper.js'],
  },
  basis: {
    adres: DEKODERY_MODELI.ktx2TranscoderLocation,
    zrodlo: 'examples/jsm/libs/basis',
    nazwy: ['basis_transcoder.js', 'basis_transcoder.wasm'],
  },
}

describe('dekodery modeli 3D z serwera sklepu', () => {
  it('lokalizacje to ścieżki sklepu zakończone ukośnikiem', () => {
    for (const { adres } of Object.values(PLIKI)) {
      expect(adres).toMatch(/^\/[a-z0-9/-]+\/$/)
    }
  })

  it('ustawDekoderyLokalne ustawia konfigurację czytaną przez <model-viewer>', () => {
    ustawDekoderyLokalne()
    const konfiguracja = (globalThis as { ModelViewerElement?: Record<string, string> })
      .ModelViewerElement
    expect(konfiguracja?.dracoDecoderLocation).toBe(DEKODERY_MODELI.dracoDecoderLocation)
    expect(konfiguracja?.ktx2TranscoderLocation).toBe(DEKODERY_MODELI.ktx2TranscoderLocation)
  })

  it('pliki w public/ są identyczne z dekoderami zainstalowanej wersji three', () => {
    for (const { adres, zrodlo, nazwy } of Object.values(PLIKI)) {
      for (const nazwa of nazwy) {
        const wPublic = readFileSync(path.join(KATALOG, 'public', adres, nazwa))
        const wPakiecie = readFileSync(path.join(THREE, zrodlo, nazwa))
        expect(wPublic.equals(wPakiecie), `${adres}${nazwa}`).toBe(true)
      }
    }
  })

  it('obok plików jest notka o pochodzeniu i licencjach', () => {
    const notka = readFileSync(path.join(KATALOG, 'public/dekodery/LICENCJE.txt'), 'utf8')
    expect(notka).toMatch(/Draco/)
    expect(notka).toMatch(/Basis Universal/)
    expect(notka).toMatch(/Apache/)
    expect(notka).toMatch(/three/)
  })

  it('CSP nie wpuszcza www.gstatic.com', async () => {
    const reguly = (await konfiguracjaNext.headers?.()) ?? []
    const polityki = reguly.flatMap((r) =>
      r.headers.filter((n) => n.key === 'Content-Security-Policy').map((n) => n.value),
    )
    expect(polityki.length).toBeGreaterThan(0)
    for (const polityka of polityki) expect(polityka).not.toContain('gstatic')
  })

  it('gravatar tylko w CSP panelu (/admin), witryna bez niego', async () => {
    const reguly = (await konfiguracjaNext.headers?.()) ?? []
    const polityka = (zrodlo: string) =>
      reguly
        .find((r) => r.source === zrodlo)
        ?.headers.find((n) => n.key === 'Content-Security-Policy')?.value ?? ''
    expect(polityka('/:path*')).toMatch(/img-src 'self' blob: data:;/)
    expect(polityka('/:path*')).not.toContain('gravatar')
    expect(polityka('/admin/:path*')).toContain(
      "img-src 'self' blob: data: https://www.gravatar.com",
    )
    // Bez wyjątku dla jsDelivr: panel nie ma pól `code`/`json` (tests/int/bezpieczenstwo/csp.int.spec.ts).
    expect(polityka('/admin/:path*')).not.toContain('https://cdn.jsdelivr.net')
  })
})
