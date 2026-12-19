/**
 * Teksty składane przez komponenty Payload: podpowiedź wyszukiwarki, zakładka „Wszystkie …”
 * i opis pliku (rozmiar, typ). Środowisko jsdom (domyślne w vitest.config.mts).
 */
import { describe, expect, it } from 'vitest'

import {
  malaLitera,
  opisPliku,
  podpowiedzWyszukiwania,
  poprawTekstyPanelu,
} from '@/panel/wyglad/teksty'

const SLOWA = { szukaj: 'Szukaj: ', lub: 'lub' }

describe('malaLitera', () => {
  it('zmniejsza pierwszą literę nazwy w środku zdania, skrótowce zostają', () => {
    expect(malaLitera('Krótki opis')).toBe('krótki opis')
    expect(malaLitera('E-mail klienta')).toBe('e-mail klienta')
    expect(malaLitera('Produkty')).toBe('produkty')
    expect(malaLitera('Łańcuch')).toBe('łańcuch')
    expect(malaLitera('SEO')).toBe('SEO')
    expect(malaLitera('ID')).toBe('ID')
    expect(malaLitera('3D')).toBe('3D')
    expect(malaLitera('')).toBe('')
  })
})

describe('podpowiedzWyszukiwania', () => {
  it('nazwy pól po „Szukaj:” małą literą, także po przecinku i „lub”', () => {
    expect(podpowiedzWyszukiwania('Szukaj: E-mail klienta lub Numer', SLOWA)).toBe(
      'Szukaj: e-mail klienta lub numer',
    )
    expect(podpowiedzWyszukiwania('Szukaj: Nazwa, Slug lub Krótki opis', SLOWA)).toBe(
      'Szukaj: nazwa, slug lub krótki opis',
    )
    expect(podpowiedzWyszukiwania('Szukaj: Nazwa', SLOWA)).toBe('Szukaj: nazwa')
  })

  it('jest idempotentna i nie rusza tekstu bez początku „Szukaj:”', () => {
    const raz = podpowiedzWyszukiwania('Szukaj: Nazwa lub Krótki opis', SLOWA)
    expect(podpowiedzWyszukiwania(raz, SLOWA)).toBe(raz)
    expect(podpowiedzWyszukiwania('Filtruj Produkty', SLOWA)).toBe('Filtruj Produkty')
  })
})

describe('opisPliku', () => {
  it('cały opis z pola relacji: rozmiar ze spacją, wymiary ze znakiem ×, typ po ludzku', () => {
    expect(opisPliku('53KB — model/gltf-binary')).toBe('53 KB, model 3D (GLB)')
    expect(opisPliku('33KB — 1000x1000 — image/webp')).toBe('33 KB, 1000×1000, obraz WebP')
    expect(opisPliku('1.5MB — image/png')).toBe('1,5 MB, obraz PNG')
    expect(opisPliku('120 bytes — text/plain')).toBe('120 B, text/plain')
  })

  it('części opisu z widoku pliku: osobne węzły rozmiaru, odstępu i typu', () => {
    expect(opisPliku('568KB')).toBe('568 KB')
    expect(opisPliku(' - ')).toBe(', ')
    expect(opisPliku(' - ')).toBe(', ')
    expect(opisPliku('x')).toBe('×')
    expect(opisPliku('1000')).toBe('1000')
    expect(opisPliku('model/gltf-binary')).toBe('model 3D (GLB)')
  })

  it('jest idempotentny', () => {
    const raz = opisPliku('33KB — 1000x1000 — image/webp')
    expect(opisPliku(raz)).toBe(raz)
    expect(opisPliku('568 KB')).toBe('568 KB')
  })
})

describe('poprawTekstyPanelu', () => {
  function drzewo(html: string): HTMLElement {
    const korzen = document.createElement('div')
    korzen.innerHTML = html
    return korzen
  }

  it('poprawia podpowiedź wyszukiwarki, zakładkę „Wszystkie …” i opisy plików', () => {
    const korzen = drzewo(`
      <input class="search-filter__input" placeholder="Szukaj: Nazwa lub Krótki opis" aria-label="Szukaj: Nazwa lub Krótki opis">
      <div class="default-list-view-tabs"><button><span>Wszystkie</span> <span>Produkty</span></button><button>Kosz</button></div>
      <div class="file-meta__size-type">568KB&nbsp;-&nbsp;model/gltf-binary</div>
      <div class="upload-relationship-details__meta">53KB — model/gltf-binary</div>
    `)
    // Węzły jak u Reacta: rozmiar, odstęp i typ to osobne węzły tekstu.
    const meta = korzen.querySelector('.file-meta__size-type')!
    meta.textContent = ''
    for (const czesc of ['568KB', ' - ', 'model/gltf-binary']) {
      meta.appendChild(document.createTextNode(czesc))
    }

    poprawTekstyPanelu(korzen, SLOWA)

    const pole = korzen.querySelector('input')!
    expect(pole.placeholder).toBe('Szukaj: nazwa lub krótki opis')
    expect(pole.getAttribute('aria-label')).toBe('Szukaj: nazwa lub krótki opis')
    const [wszystkie, kosz] = korzen.querySelectorAll('.default-list-view-tabs > button')
    expect(wszystkie!.textContent).toBe('Wszystkie produkty')
    expect(kosz!.textContent).toBe('Kosz')
    expect(meta.textContent).toBe('568 KB, model 3D (GLB)')
    expect(meta.childNodes).toHaveLength(3)
    expect(korzen.querySelector('.upload-relationship-details__meta')!.textContent).toBe(
      '53 KB, model 3D (GLB)',
    )
  })

  it('drugie przejście niczego nie zmienia (obserwator zmian nie kręci się w kółko)', () => {
    const korzen = drzewo(
      '<div class="default-list-view-tabs"><button>Wszystkie Modele 3D</button></div>',
    )
    const przycisk = korzen.querySelector('button')!
    przycisk.textContent = ''
    for (const czesc of ['Wszystkie', ' ', 'Modele 3D']) {
      przycisk.appendChild(document.createTextNode(czesc))
    }
    poprawTekstyPanelu(korzen, SLOWA)
    expect(przycisk.textContent).toBe('Wszystkie modele 3D')

    const zmiany: MutationRecord[] = []
    const obserwator = new MutationObserver((z) => zmiany.push(...z))
    obserwator.observe(korzen, { subtree: true, characterData: true, attributes: true })
    poprawTekstyPanelu(korzen, SLOWA)
    zmiany.push(...obserwator.takeRecords())
    obserwator.disconnect()
    expect(zmiany).toHaveLength(0)
  })
})
