/** Małe pliki modeli do testów „Druk z Twojego pliku”. */

/** Binarny STL: 80 bajtów nagłówka, liczba trójkątów, po 50 bajtów na trójkąt. */
export function stlBinarny(trojkaty: number, naglowek = 'model testowy'): Buffer {
  const bufor = Buffer.alloc(84 + 50 * trojkaty)
  bufor.write(naglowek.slice(0, 80), 0, 'latin1')
  bufor.writeUInt32LE(trojkaty, 80)
  for (let i = 0; i < trojkaty; i++) {
    const poczatek = 84 + 50 * i
    // Normalna (0,0,1) i trzy wierzchołki trójkąta w płaszczyźnie z = 0.
    const liczby = [0, 0, 1, 0, 0, 0, 10, 0, 0, 0, 10, 0]
    liczby.forEach((liczba, j) => bufor.writeFloatLE(liczba, poczatek + 4 * j))
  }
  return bufor
}

export function stlTekstowy(): Buffer {
  return Buffer.from(
    [
      'solid kostka',
      '  facet normal 0 0 1',
      '    outer loop',
      '      vertex 0 0 0',
      '      vertex 10 0 0',
      '      vertex 0 10 0',
      '    endloop',
      '  endfacet',
      'endsolid kostka',
      '',
    ].join('\n'),
  )
}

/**
 * Najmniejszy „3MF” do testów: nagłówek lokalny ZIP, nazwy części OPC i rekord końca archiwum.
 * Sprawdzenie zawartości patrzy na sygnatury i nazwy części, nie rozpakowuje archiwum.
 */
export function trzyMf(): Buffer {
  return Buffer.concat([
    Buffer.from('PK\u0003\u0004'),
    Buffer.alloc(26),
    Buffer.from('[Content_Types].xml'),
    Buffer.from('<Types/>'),
    Buffer.from('PK\u0003\u0004'),
    Buffer.alloc(26),
    Buffer.from('3D/3dmodel.model'),
    Buffer.from('<model/>'),
    Buffer.from('PK\u0005\u0006'),
    Buffer.alloc(18),
  ])
}
