import type { Field } from 'payload'

/** Pola produktu specyficzne dla druku 3D (zakładka „Druk 3D” w panelu). */
export const polaDruku: Field[] = [
  {
    name: 'krotkiOpis',
    label: 'Krótki opis',
    type: 'textarea',
    admin: { description: 'Jedno lub dwa zdania pod nazwą produktu.' },
  },
  {
    name: 'material',
    label: 'Materiał',
    type: 'text',
    admin: { description: 'Np. „PLA mat”, „PETG”.' },
  },
  {
    name: 'wymiaryMm',
    label: 'Wymiary (mm)',
    type: 'group',
    fields: [
      {
        type: 'row',
        fields: [
          { name: 'szerokosc', label: 'Szerokość', type: 'number', min: 0 },
          { name: 'glebokosc', label: 'Głębokość', type: 'number', min: 0 },
          { name: 'wysokosc', label: 'Wysokość', type: 'number', min: 0 },
        ],
      },
    ],
  },
  {
    type: 'row',
    fields: [
      { name: 'wagaG', label: 'Waga (g)', type: 'number', min: 0 },
      { name: 'czasDrukuH', label: 'Czas druku (h)', type: 'number', min: 0 },
      { name: 'warstwaMm', label: 'Wysokość warstwy (mm)', type: 'number', min: 0 },
    ],
  },
  {
    name: 'model3d',
    label: 'Model 3D (GLB)',
    type: 'upload',
    relationTo: 'modele3d',
    admin: { description: 'Opcjonalny. Bez modelu strona produktu pokazuje tylko zdjęcia.' },
  },
]
