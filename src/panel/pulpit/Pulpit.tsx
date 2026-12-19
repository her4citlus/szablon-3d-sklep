import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import type { Payload } from 'payload'

import { checkRole } from '@/access/utilities'
import { odmiana } from '@/lib/sklep/tekst'
import { formatujCene } from '@/lib/sklep/waluta'
import { DOZWOLONE_PRZEJSCIA, ETYKIETY_STATUSU } from '@/lib/zamowienie/statusy'
import { EksportCsv } from '@/panel/eksport/EksportCsv'
import { OpinieDoZatwierdzenia } from '@/panel/opinie/OpinieDoZatwierdzenia'
import { formatujDate } from '@/panel/etykiety'
import { KopiaZapasowa } from '@/panel/kopia/KopiaZapasowa'
import { AkcjeZamowienia } from '@/panel/zamowienie/AkcjeZamowienia'
import { NapisPozycji } from '@/panel/zamowienie/NapisPozycji'
import type { User } from '@/payload-types'

import {
  opisListyDoRuchu,
  pobierzDanePulpitu,
  type DanePulpitu,
  type FilamentKoloru,
  type PozycjaKolejki,
} from './dane'
import { KartaLimitu } from './KartaLimitu'
import { zbudujListeKontrolna, type ListaKontrolna, type PunktListy } from './listaKontrolna'
import { SekcjaSzpul } from './Szpule'
import { PrzerwaNaPulpicie } from './Przerwa'
import { OstrzezeniaPlatnosci, UwagaObcietychDanych } from './OstrzezeniaPlatnosci'
import { SekcjaStatystyk } from './SekcjaStatystyk'
import { pobierzWplatyDoWyjasnienia, type WplataDoWyjasnienia } from './wplatyDoWyjasnienia'
import { ZapytaniaODrukNaPulpicie } from './ZapytaniaODruk'

type Props = {
  payload: Payload
  user?: User | null
}

const ZNAK_STANU: Record<PunktListy['stan'], string> = {
  gotowe: 'Gotowe',
  'do-zrobienia': 'Do zrobienia',
  informacja: 'Informacja',
}

const sztuki = (n: number): string => `${n} szt.`

/** Gramy jako „120 g” albo „1,25 kg”. */
function waga(gramy: number): string {
  return gramy >= 1000
    ? `${(gramy / 1000).toLocaleString('pl-PL', { maximumFractionDigits: 2 })} kg`
    : `${Math.round(gramy)} g`
}

function PunktyListy({ punkty }: { punkty: ListaKontrolna['punkty'] }) {
  return (
    <ul className="sklep-lista-kontrolna">
      {punkty.map((p) => (
        <li
          key={p.klucz}
          className={`sklep-lista-kontrolna__punkt sklep-lista-kontrolna__punkt--${p.stan}`}
        >
          <span className="sklep-lista-kontrolna__stan">{ZNAK_STANU[p.stan]}</span>
          <div>
            <h3>{p.tytul}</h3>
            <p>{p.opis}</p>
            {p.wskazowka && (
              <p className="sklep-lista-kontrolna__wskazowka">Technicznie: {p.wskazowka}</p>
            )}
            {p.adres && p.etykietaAdresu && <Link href={p.adres}>{p.etykietaAdresu}</Link>}
          </div>
        </li>
      ))}
    </ul>
  )
}

function ListaUruchomienia({ lista }: { lista: ListaKontrolna }) {
  const doZrobienia = lista.punkty.filter((p) => p.stan === 'do-zrobienia')
  const pozostale = lista.punkty.filter((p) => p.stan !== 'do-zrobienia')
  return (
    <section className="sklep-pulpit__sekcja" aria-labelledby="pulpit-uruchomienie">
      <h2 id="pulpit-uruchomienie">Zanim wpuścisz klientów</h2>
      <p className="sklep-pulpit__opis">
        Zostało {lista.doZrobienia === 1 ? '1 rzecz' : `${lista.doZrobienia} rzeczy`} do zrobienia.
        Ta lista zniknie, gdy wszystko będzie gotowe.
      </p>
      <PunktyListy punkty={doZrobienia} />
      {pozostale.length > 0 && (
        <details className="sklep-lista-kontrolna__reszta">
          <summary>Gotowe i informacje ({pozostale.length})</summary>
          <PunktyListy punkty={pozostale} />
        </details>
      )}
    </section>
  )
}

function Liczniki({ dane }: { dane: DanePulpitu }) {
  return (
    <ul className="sklep-liczniki">
      {dane.liczniki.map((l) => (
        <li key={l.klucz}>
          <Link href={l.adres} className={`sklep-licznik sklep-licznik--${l.klucz}`}>
            <span className="sklep-licznik__liczba">{l.liczba}</span>
            <span className="sklep-licznik__etykieta">{l.etykieta}</span>
            <span className="sklep-licznik__opis">{l.opis}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function Przychod({ dane }: { dane: DanePulpitu }) {
  return (
    <section className="sklep-pulpit__sekcja" aria-labelledby="pulpit-przychod">
      <h2 id="pulpit-przychod">Przychód z opłaconych zamówień</h2>
      <dl className="sklep-przychod">
        {dane.przychod.map((p) => (
          <div key={p.dni}>
            <dt>Ostatnie {p.dni} dni</dt>
            <dd>
              <strong>{formatujCene(p.kwotaGrosze)}</strong>
              <span>
                {`${p.zamowien} ${odmiana(p.zamowien, 'zamówienie', 'zamówienia', 'zamówień')}`},
                razem z dostawą
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function DoZrobienia({ dane }: { dane: DanePulpitu }) {
  const opis = opisListyDoRuchu({
    pokazane: dane.doRuchu.length,
    razem: dane.doRuchuRazem,
    czekaOnline: dane.czekaOnline,
  })
  return (
    <section className="sklep-pulpit__sekcja" aria-labelledby="pulpit-do-zrobienia">
      <h2 id="pulpit-do-zrobienia">Zamówienia do obsłużenia</h2>
      {dane.doRuchu.length === 0 ? (
        <p className="sklep-pulpit__pusto">
          Żadne zamówienie nie czeka teraz na Twój ruch.{opis ? ` ${opis}` : ''}
        </p>
      ) : (
        <>
          <ul className="sklep-do-ruchu">
            {dane.doRuchu.map((z) => (
              <li key={z.id}>
                <div className="sklep-do-ruchu__opis">
                  <Link href={`/admin/collections/orders/${z.id}`}>{z.numer}</Link>
                  <span className={`sklep-stan sklep-stan--${z.status}`}>
                    {ETYKIETY_STATUSU[z.status]}
                  </span>
                  <span>
                    {z.klient} · {formatujCene(z.kwotaGrosze)}
                    {z.dostawa ? ` · ${z.dostawa}` : ''}
                  </span>
                  <span className="sklep-do-ruchu__data">złożone {formatujDate(z.zlozono)}</span>
                </div>
                <AkcjeZamowienia
                  zamowienieId={z.id}
                  numer={z.numer}
                  kwotaGrosze={z.kwotaGrosze}
                  dozwolone={DOZWOLONE_PRZEJSCIA[z.status]}
                  czyPrzelew={z.dostawca === 'przelew'}
                  tryb="skrot"
                />
              </li>
            ))}
          </ul>
          {opis && (
            <p className="sklep-pulpit__opis">
              {opis} <Link href="/admin/collections/orders">Otwórz wszystkie zamówienia</Link>
            </p>
          )}
        </>
      )}
    </section>
  )
}

function DoWyjasnienia({ wplaty }: { wplaty: WplataDoWyjasnienia[] }) {
  return (
    <section className="sklep-pulpit__sekcja" aria-labelledby="pulpit-do-wyjasnienia">
      <h2 id="pulpit-do-wyjasnienia">Płatności do wyjaśnienia</h2>
      <p className="sklep-pulpit__opis">
        Wpłata przyszła na zamówienie, które było już anulowane. Skontaktuj się z klientem: zwróć
        pieniądze albo umów się na realizację.
      </p>
      <ul className="sklep-do-ruchu">
        {wplaty.map((w) => (
          <li key={w.id}>
            <div className="sklep-do-ruchu__opis">
              <Link href={`/admin/collections/orders/${w.id}`}>{w.numer}</Link>
              <span>
                {w.klient} · {formatujCene(w.kwotaGrosze)}
              </span>
              {w.opis && <span className="sklep-do-ruchu__data">{w.opis}</span>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

function WierszKolejki({ pozycja }: { pozycja: PozycjaKolejki }) {
  return (
    <tr>
      <th scope="row">
        {pozycja.nazwa}
        <NapisPozycji napis={pozycja.napis} numerZamowienia={pozycja.numerZamowienia} />
      </th>
      <td>{pozycja.kolor ?? '—'}</td>
      <td>{pozycja.rozmiar ?? '—'}</td>
      <td className="sklep-tabela__liczba">
        {pozycja.doDruku > 0 ? sztuki(pozycja.doDruku) : '—'}
      </td>
      <td className="sklep-tabela__liczba">{pozycja.wDruku > 0 ? sztuki(pozycja.wDruku) : '—'}</td>
    </tr>
  )
}

function Filament({ filament }: { filament: FilamentKoloru[] }) {
  if (filament.length === 0) return null
  return (
    <div className="sklep-filament">
      <h3>Ile filamentu na rzeczy do druku</h3>
      <ul>
        {filament.map((f) => (
          <li key={f.kolor}>
            <span>{f.kolor}</span>
            <strong>{f.gramy > 0 ? `około ${waga(f.gramy)}` : 'brak wagi produktu'}</strong>
            <span>
              {sztuki(f.sztuk)}
              {f.sztukBezWagi > 0 && f.gramy > 0
                ? `, w tym ${sztuki(f.sztukBezWagi)} bez wagi`
                : ''}
            </span>
          </li>
        ))}
      </ul>
      <p className="sklep-pulpit__opis">
        To szacunek: waga gotowego produktu razy liczba sztuk. Nie liczy podpór, wypełnienia
        testowego ani nieudanych wydruków, więc miej zapas.
      </p>
    </div>
  )
}

function KolejkaDruku({ dane }: { dane: DanePulpitu }) {
  return (
    <section className="sklep-pulpit__sekcja" aria-labelledby="pulpit-kolejka">
      <h2 id="pulpit-kolejka">Kolejka druku</h2>
      {dane.kolejka.length === 0 ? (
        <p className="sklep-pulpit__pusto">Nie ma teraz nic do wydrukowania.</p>
      ) : (
        <>
          <p className="sklep-pulpit__opis">
            Pozycje z opłaconych zamówień, zebrane według produktu, koloru i rozmiaru. Rzeczy z
            własnym napisem mają osobne wiersze z napisem i numerem zamówienia.
          </p>
          {/* Przewijanie w bok na wąskim ekranie, z fokusem dla klawiatury (WCAG 2.1.1). */}
          <div
            className="sklep-tabela-przewijana"
            role="region"
            aria-labelledby="pulpit-kolejka"
            tabIndex={0}
          >
            <table className="sklep-tabela">
              <thead>
                <tr>
                  <th scope="col">Produkt</th>
                  <th scope="col">Kolor filamentu</th>
                  <th scope="col">Rozmiar</th>
                  <th scope="col" className="sklep-tabela__liczba">
                    Do druku
                  </th>
                  <th scope="col" className="sklep-tabela__liczba">
                    W druku
                  </th>
                </tr>
              </thead>
              <tbody>
                {dane.kolejka.map((p) => (
                  <WierszKolejki key={p.klucz} pozycja={p} />
                ))}
              </tbody>
            </table>
          </div>
          <Filament filament={dane.filament} />
        </>
      )}
    </section>
  )
}

/** Pulpit „Dziś”: co jest do zrobienia w sklepie. Zastępuje domyślną listę kolekcji Payload. */
export async function Pulpit({ payload, user }: Props) {
  // Do panelu wchodzi tylko administrator (`access.admin`), ale dane czytamy z pominięciem
  // kontroli dostępu, więc sprawdzamy rolę jeszcze raz tutaj.
  if (!user || !checkRole(['admin'], user)) return null

  const [dane, lista, wplaty] = await Promise.all([
    pobierzDanePulpitu(payload),
    zbudujListeKontrolna(payload, user.id),
    pobierzWplatyDoWyjasnienia(payload),
  ])

  return (
    <Gutter className="sklep-pulpit">
      <header className="sklep-pulpit__naglowek">
        <h1>Dziś</h1>
        <p>stan na {formatujDate(new Date().toISOString())}</p>
      </header>

      <PrzerwaNaPulpicie payload={payload} />

      {/* Najpierw liczby i zamówienia czekające na ruch, potem lista przed startem sklepu
          (bywa długa, a nie zmienia się z dnia na dzień). */}
      {dane.saZamowienia && (
        <>
          <UwagaObcietychDanych dane={dane} />
          <Liczniki dane={dane} />
          <DoZrobienia dane={dane} />
        </>
      )}

      {wplaty.length > 0 && <DoWyjasnienia wplaty={wplaty} />}
      <OstrzezeniaPlatnosci dane={dane} />
      <ZapytaniaODrukNaPulpicie payload={payload} />
      <OpinieDoZatwierdzenia payload={payload} />

      {lista.doZrobienia > 0 && <ListaUruchomienia lista={lista} />}

      <KartaLimitu payload={payload} />

      {dane.saZamowienia ? (
        <>
          <KolejkaDruku dane={dane} />
          <SekcjaSzpul payload={payload} filament={dane.filament} />
          <Przychod dane={dane} />
          <SekcjaStatystyk payload={payload} />
          <section className="sklep-pulpit__sekcja" aria-labelledby="pulpit-eksport">
            <h2 id="pulpit-eksport">Zamówienia do pliku</h2>
            <EksportCsv />
          </section>
        </>
      ) : (
        <p className="sklep-pulpit__pusto sklep-pulpit__pusto--caly">
          Nie ma jeszcze żadnych zamówień. Gdy klient złoży pierwsze, zobaczysz je tutaj.
        </p>
      )}

      <KopiaZapasowa payload={payload} />
    </Gutter>
  )
}
