import { expect, type Page } from '@playwright/test'

import { PRODUKT_WZORCOWY, TRASY, oczekujKwoty, tid, wejdz, wybierz, wymagaj } from './kontrakt'

/** Wazon Spirala w kolorze Szałwia i rozmiarze 24 cm: cena rośnie o dopłatę rozmiaru. */
export async function skonfigurujWazon(page: Page): Promise<number> {
  await wejdz(page, TRASY.produkt(PRODUKT_WZORCOWY.slug))
  const cena = await wymagaj(page, 'cena-produktu')
  await oczekujKwoty(cena, PRODUKT_WZORCOWY.cenaGrosze, 'Cena bazowa Wazonu Spirala')

  await wymagaj(page, 'probka-koloru')
  const probka = tid(page, 'probka-koloru').and(
    page.getByRole('button', { name: PRODUKT_WZORCOWY.kolorInny, exact: true }),
  )
  await expect(
    probka,
    `Brak przycisku data-testid="probka-koloru" z aria-label="${PRODUKT_WZORCOWY.kolorInny}"`,
  ).toBeVisible()
  await wybierz(probka, `Próbka koloru ${PRODUKT_WZORCOWY.kolorInny}`)

  await wymagaj(page, 'wybor-rozmiaru')
  const rozmiar = tid(page, 'wybor-rozmiaru').filter({ hasText: PRODUKT_WZORCOWY.rozmiarWiekszy })
  await expect(
    rozmiar,
    `Brak przycisku data-testid="wybor-rozmiaru" z tekstem "${PRODUKT_WZORCOWY.rozmiarWiekszy}"`,
  ).toBeVisible()
  await wybierz(rozmiar, `Rozmiar ${PRODUKT_WZORCOWY.rozmiarWiekszy}`)

  const oczekiwana = PRODUKT_WZORCOWY.cenaGrosze + PRODUKT_WZORCOWY.doplataRozmiaruGrosze
  await oczekujKwoty(
    cena,
    oczekiwana,
    `Cena po wyborze rozmiaru ${PRODUKT_WZORCOWY.rozmiarWiekszy}`,
  )
  await expect(await wymagaj(page, 'ilosc'), 'Domyślna ilość powinna wynosić 1').toHaveValue('1')
  return oczekiwana
}

/** Otwiera szufladę koszyka, jeśli nie otworzyła się sama po dodaniu produktu. */
export async function otworzSzuflade(page: Page): Promise<void> {
  const szuflada = tid(page, 'koszyk-szuflada')
  if (!(await szuflada.isVisible())) {
    await (await wymagaj(page, 'koszyk-otworz')).click()
  }
  await wymagaj(page, 'koszyk-szuflada', 'szuflada koszyka po kliknięciu koszyk-otworz')
}

/** Dodaje skonfigurowany wazon do koszyka i zostawia otwartą szufladę. Zwraca cenę pozycji w groszach. */
export async function dodajWazonDoKoszyka(page: Page): Promise<number> {
  const cena = await skonfigurujWazon(page)
  await (await wymagaj(page, 'dodaj-do-koszyka')).click()
  await expect(
    tid(page, 'koszyk-licznik').first(),
    'Licznik koszyka (koszyk-licznik) po dodaniu jednej sztuki',
  ).toHaveText(/\b1\b/)
  await otworzSzuflade(page)
  return cena
}
